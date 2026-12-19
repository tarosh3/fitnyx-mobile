import { isAuthRetryableFetchError } from '@supabase/supabase-js';

import { AUTH_DEADLINE_MS, DEADLINE, withDeadline } from '@/src/lib/deadline';
import { isDefinitelyOffline } from '@/src/lib/network';
import { getStoredSession, supabase } from '@/src/lib/supabase';
import { idbGet, idbGetStale, idbSet } from '@/src/lib/cache/indexeddb';
import { getApiBaseUrl } from '@/src/lib/config/backend';
import { reportServerDown } from '@/src/lib/serverStatus';
import { secureStorage } from '@/src/lib/secureStorage';

export const API_BASE_URL = getApiBaseUrl();

const SESSION_ID_KEY = 'fitnyx-session-id';

// Endpoints that talk to AI services and need a longer timeout than the default 10s.
// '/activities': a Roam upload can carry a few hundred KB of GPS points.
// '/diet/photo': a vision model reads the photo (the backend gives it 40 s).
const LONG_TIMEOUT_ENDPOINTS = ['/agent/', '/diet/generate', '/activities', '/diet/photo'];
const DEFAULT_TIMEOUT_MS = 10_000;
// Onboarding has nothing saved on the phone to fall back to, so it waits for a
// sleeping server to wake up instead of failing after 10 s.
const PATIENT_ENDPOINTS = ['/onboarding', '/username'];
const PATIENT_TIMEOUT_MS = 60_000;
// Must sit ABOVE the backend's NVIDIA client timeout (180s) — otherwise the app
// aborts mid-generation and cancels the backend's request context (a large diet
// plan can take ~90-150s to generate), surfacing a spurious failure.
const LONG_TIMEOUT_MS = 190_000;

// Module-scope caches so parallel API calls don't each hit SecureStore.
// Both are invalidated whenever Supabase emits a token refresh / sign-out.
let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0;
let cachedBackendSessionId: string | null | undefined; // undefined = not yet loaded
let inflightSessionFetch: Promise<string | null> | null = null;

// --- Global auth-invalidation latch ------------------------------------------
// Flipped when the backend tells us the session is gone for good — revoked by a
// login on another device, or our Supabase refresh token is dead. Once set,
// every fetchWithAuth fails fast and quiet (no network, no per-caller error log)
// instead of each provider independently hitting a 401 and logging its own error.
// Cleared on the next successful registerSession (api/auth.ts) or local SIGNED_OUT.
export type AuthFailureReason = 'session_revoked' | 'expired' | 'invite_required' | 'invite_expired';

let authInvalidated = false;
let authFailureReason: AuthFailureReason | null = null;

/** Error thrown for any "the user is signed out" condition. Callers should bail quietly. */
export class AuthError extends Error {
  readonly isAuthError = true;
  code: string;
  reason: AuthFailureReason | null;
  constructor(message: string, code: string, reason: AuthFailureReason | null = null) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.reason = reason;
  }
}

/** True for any error meaning the session is gone — callers use this to skip error logging. */
export function isAuthError(error: unknown): error is AuthError {
  return (
    error instanceof AuthError ||
    (typeof error === 'object' && error !== null && (error as { isAuthError?: boolean }).isAuthError === true)
  );
}

/**
 * Thrown by registerSession when the backend refuses to create a session
 * because the user has no live invite-access window (403 INVITE_REQUIRED /
 * INVITE_EXPIRED). Defined here (not api/auth.ts) so fetchWithAuth can detect
 * it without an import cycle.
 */
export class InviteGateError extends Error {
  readonly isInviteGateError = true;
  code: 'INVITE_REQUIRED' | 'INVITE_EXPIRED';
  constructor(message: string, code: 'INVITE_REQUIRED' | 'INVITE_EXPIRED') {
    super(message);
    this.name = 'InviteGateError';
    this.code = code;
  }
}

export function isInviteGateError(error: unknown): error is InviteGateError {
  return (
    error instanceof InviteGateError ||
    (typeof error === 'object' && error !== null && (error as { isInviteGateError?: boolean }).isInviteGateError === true)
  );
}

/** Cleared by api/auth.ts after a successful (re)registration restores a live session. */
export function _resetAuthInvalidated() {
  authInvalidated = false;
  authFailureReason = null;
  authFailureRedirectSuppressed = false;
}

// Set by deliberate sign-out flows (account deletion) before the backend revokes
// all sessions. Concurrent in-flight calls then 401 with SESSION_REVOKED; without
// this latch the global handler would race the flow's own signOut() and land the
// user on /login?reason=session_revoked ("logged in elsewhere") right after they
// deleted their account. Cleared on SIGNED_OUT, on registerSession, or explicitly
// with `false` when the flow fails before signing out.
let authFailureRedirectSuppressed = false;
export function _suppressAuthFailureRedirect(suppress: boolean = true) {
  authFailureRedirectSuppressed = suppress;
}

// Centralizes the one-time sign-out trigger. Re-entrant calls only re-wipe the
// cheap caches; the redirect/sign-out side effect fires exactly once per outage.
function invalidateAuth(reason: AuthFailureReason) {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
  cachedBackendSessionId = null;
  // Best-effort durable wipe so a relaunch doesn't replay the dead session id.
  secureStorage.removeItem(SESSION_ID_KEY).catch(() => undefined);
  if (authInvalidated) return;
  authInvalidated = true;
  authFailureReason = reason;
  if (!authFailureRedirectSuppressed) {
    onAuthFailureCallback?.(reason);
  }
}

supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') {
    cachedAccessToken = null;
    cachedAccessTokenExpiresAt = 0;
    cachedBackendSessionId = null;
    authInvalidated = false;
    authFailureReason = null;
    authFailureRedirectSuppressed = false;
    return;
  }
  if (session?.access_token) {
    cachedAccessToken = session.access_token;
    cachedAccessTokenExpiresAt = (session.expires_at ?? 0) * 1000;
  }
});

/**
 * Thrown when the token can't be refreshed for lack of network. No `status`,
 * like a failed fetch, so offline fallbacks treat it as "offline".
 */
export class NetworkUnavailableError extends TypeError {
  constructor() {
    super('Network request failed');
    this.name = 'NetworkUnavailableError';
  }
}

async function getAccessToken(): Promise<string | null> {
  // Use the in-memory token if it's still valid for at least 30 more seconds.
  // Avoids the SecureStore decrypt cost on every API call.
  if (cachedAccessToken && cachedAccessTokenExpiresAt - Date.now() > 30_000) {
    return cachedAccessToken;
  }
  if (inflightSessionFetch) return inflightSessionFetch;
  inflightSessionFetch = (async () => {
    try {
      // Offline, don't ask Supabase: with an expired token getSession() spends
      // ~30 s retrying the refresh — every API call (and screen) waited on it.
      if (await isDefinitelyOffline()) {
        const stored = await getStoredSession();
        if (stored?.access_token && (stored.expires_at ?? 0) * 1000 - Date.now() > 30_000) {
          return stored.access_token;
        }
        throw new NetworkUnavailableError();
      }
      // A connection that hangs (weak signal, DNS down) isn't "definitely offline",
      // and Supabase retries a refresh for 30+ s. Take the offline path instead.
      const lookup = await withDeadline(supabase.auth.getSession(), AUTH_DEADLINE_MS);
      if (lookup === DEADLINE) throw new NetworkUnavailableError();
      const { data: { session }, error: sessionError } = lookup;
      if (session?.access_token) {
        cachedAccessToken = session.access_token;
        cachedAccessTokenExpiresAt = (session.expires_at ?? 0) * 1000;
        return session.access_token;
      }
      // Offline with an expired access token: the refresh couldn't reach
      // Supabase, which keeps the session and refreshes it once the network is
      // back. Fail like fetch does so callers take their offline path — signing
      // out here logged users out (and wiped the offline queue) the moment they
      // used the app offline more than an hour after their last refresh.
      if (isAuthRetryableFetchError(sessionError)) throw new NetworkUnavailableError();
      // Stored session is gone — try one forced refresh before giving up.
      const { data: { session: refreshed }, error } = await supabase.auth.refreshSession();
      if (!error && refreshed?.access_token) {
        cachedAccessToken = refreshed.access_token;
        cachedAccessTokenExpiresAt = (refreshed.expires_at ?? 0) * 1000;
        return refreshed.access_token;
      }
      if (isAuthRetryableFetchError(error)) throw new NetworkUnavailableError();
      // Refresh failed — our own session is dead. Latch + push to /login.
      invalidateAuth('expired');
      return null;
    } catch (error) {
      if ((error as Error)?.name === 'NetworkUnavailableError') throw error;
      invalidateAuth('expired');
      return null;
    } finally {
      inflightSessionFetch = null;
    }
  })();
  return inflightSessionFetch;
}

// Exposed so api/auth.ts can reset the cache after register/clear
export function _invalidateBackendSessionIdCache(next?: string | null) {
  cachedBackendSessionId = next === undefined ? undefined : next;
}

// AuthProvider registers a callback so we can trigger a forced sign-out from
// deep inside fetchWithAuth without circular imports.
let onAuthFailureCallback: ((reason?: AuthFailureReason) => void) | null = null;
export function _registerAuthFailureHandler(cb: (reason?: AuthFailureReason) => void) {
  onAuthFailureCallback = cb;
}

async function getBackendSessionId(): Promise<string | null> {
  if (cachedBackendSessionId !== undefined) return cachedBackendSessionId;
  try {
    const id = await secureStorage.getItem(SESSION_ID_KEY);
    cachedBackendSessionId = id;
    return id;
  } catch {
    cachedBackendSessionId = null;
    return null;
  }
}

// The gateway in front of a server that is down or still starting.
const GATEWAY_DOWN = [502, 503, 504];

/** One request with a deadline covering the whole answer, body included. */
async function send(endpoint: string, options: RequestInit, headers: Record<string, string>) {
  const long = LONG_TIMEOUT_ENDPOINTS.some((p) => endpoint.startsWith(p));
  const patient = PATIENT_ENDPOINTS.some((p) => endpoint.startsWith(p));
  const timeoutMs = long ? LONG_TIMEOUT_MS : patient ? PATIENT_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, { ...options, headers, signal: controller.signal });
    const text = await response.text();
    if (GATEWAY_DOWN.includes(response.status)) reportServerDown();
    return { response, text };
  } catch (error) {
    if (!long) reportServerDown(); // a long request can time out on a healthy server
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

const parseJson = (text: string): any => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

// Lazy require (not import()): avoids the static circular import with api/auth.ts
// and, unlike native dynamic import, runs under jest without --experimental-vm-modules.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const authApi = () => require('@/src/lib/api/auth') as typeof import('@/src/lib/api/auth');

/**
 * A live session id to use instead of `stale`: the one another request already got,
 * else a new registration (shared by every request that needs one). Null when the
 * session can't be renewed; auth is then invalidated. A server or network failure
 * throws NetworkUnavailableError and keeps the user signed in.
 */
async function renewSession(stale: string | null): Promise<string | null> {
  const current = await getBackendSessionId();
  if (current && current !== stale) return current;
  // Asked again rather than passed in: the user may have signed out meanwhile.
  const accessToken = await getAccessToken();
  if (!accessToken) return null;
  try {
    return await authApi().registerSession(accessToken);
  } catch (error) {
    // The gate refused a new session: without this latch every poller
    // (WorkoutProvider etc.) would loop re-register → 403 forever.
    if (isInviteGateError(error)) {
      const reason: AuthFailureReason = error.code === 'INVITE_EXPIRED' ? 'invite_expired' : 'invite_required';
      invalidateAuth(reason);
      throw new AuthError(error.message, error.code, reason);
    }
    // Only the server refusing this account ends the session. Until 2026-12-19 a
    // timeout did too, which signed users out (and wiped unsynced workouts) when
    // the server was slow.
    if ((error as { status?: number })?.status === 401) {
      invalidateAuth('expired');
      return null;
    }
    throw new NetworkUnavailableError();
  }
}

export async function fetchWithAuth(endpoint: string, options: RequestInit = {}) {
  // Auth already known-dead — fail fast and quiet, no network, no per-caller log.
  if (authInvalidated) {
    throw new AuthError('No active session', 'AUTH_INVALIDATED', authFailureReason);
  }

  const accessToken = await getAccessToken();
  if (!accessToken) {
    // getAccessToken already latched via invalidateAuth() when the refresh failed.
    throw new AuthError('No active session', 'NO_SESSION', authFailureReason);
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  // A session is being registered right now: its id is about to replace ours, so
  // sending the old one would only come back "revoked". A failure is handled below.
  await authApi().pendingRegistration()?.catch(() => undefined);

  // Attach session ID for single-device validation (if registered)
  const sessionId = await getBackendSessionId();
  if (sessionId) {
    headers['X-Session-ID'] = sessionId;
  }

  let { response, text } = await send(endpoint, options, headers);
  const rejection: string | undefined = response.status === 401 ? parseJson(text)?.code : undefined;

  // "Revoked" for an id we no longer use: this request left before the app
  // registered its current session. Not another device, so not a sign-out.
  const current = rejection === 'SESSION_REVOKED' ? await getBackendSessionId() : null;
  const replaced = rejection === 'SESSION_REVOKED' && !authInvalidated
    && (!!authApi().pendingRegistration() || (!!current && current !== sessionId));

  // Session revoked = the account logged in on another device. Do NOT
  // re-register (that revokes the other device and the two ping-pong, each
  // revoking the other on its next request). Latch, sign out once, and throw a
  // typed AuthError so every in-flight caller bails quietly.
  if (rejection === 'SESSION_REVOKED' && !replaced) {
    invalidateAuth('session_revoked');
    throw new AuthError(
      parseJson(text)?.error || 'Session revoked. You may be logged in on another device.',
      rejection,
      'session_revoked',
    );
  }

  // Session missing (never registered), expired (the user's own 7-day window
  // lapsed) or replaced — silently get the current one before giving up.
  if (rejection === 'SESSION_MISSING' || rejection === 'SESSION_EXPIRED' || replaced) {
    // If auth is already invalidated (e.g. a revoke just wiped our session id),
    // do NOT re-register — that would resurrect a revoked device. Fail quiet.
    if (authInvalidated) {
      throw new AuthError(parseJson(text)?.error || 'Signed out', rejection!, authFailureReason);
    }
    const renewed = await renewSession(sessionId);
    if (!renewed) {
      throw new AuthError(parseJson(text)?.error || 'Session expired. Please log in again.', rejection!, 'expired');
    }
    // Only auto-retry idempotent methods. Replaying a POST/PUT/PATCH/DELETE can
    // create duplicate sessions, metrics, threads, etc. — the caller gets a
    // normal retryable error and decides.
    const method = (options.method || 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      ({ response, text } = await send(endpoint, options, { ...headers, 'X-Session-ID': renewed }));
    }
  }

  // Safely parse JSON — backend may return plain-text or HTML error pages
  const body = text ? parseJson(text) : null;
  if (response.ok) return body === undefined ? text : body;

  const wrapped = new Error(
    body?.error || `API call failed: ${body === undefined ? `${response.status} ` : ''}${response.statusText}`,
  ) as Error & { status?: number; data?: any; code?: string };
  wrapped.status = response.status;
  wrapped.data = body === undefined ? text : body;
  if (body?.code) wrapped.code = body.code;
  throw wrapped;
}

export interface SaveMetricInput {
  weight_kg?: number;
  height_cm?: number;
  body_fat_pct?: number;
  measurements?: Record<string, number>;
  notes?: string;
  source?: string;
}

export async function saveMetric(data: SaveMetricInput) {
  return fetchWithAuth('/metrics', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function fetchMetricsHistory() {
  return fetchWithAuth('/metrics');
}

export async function fetchLatestMetric() {
  return fetchWithAuth('/metrics/latest');
}

export async function deleteMetric(id: string) {
  return fetchWithAuth(`/metrics/${id}`, { method: 'DELETE' });
}

export interface DietFoodItem {
  dish: string;
  descriptor?: string;
  composition?: {
    base?: string;
    protein?: string;
    veggies?: string;
    flavor?: string;
    fat?: string;
    extras?: string;
  };
  ingredients?: string[];
  /** Set on alternatives in plans generated from 2026-10-14 on. */
  veg?: boolean;
  calories?: number;
  macros?: { p: string; c: string; f: string };
}

/** A measured ingredient of a planned meal (plans generated from 2026-10-14 on). */
export interface DietPlanIngredient {
  name: string;
  qty: string;
  kcal?: number;
}

export interface DietPlan {
  id: string;
  user_id: string;
  plan_data: {
    summary: string;
    total_calories: number;
    macros: { protein: string; carbs: string; fats: string };
    meals: {
      name: string;
      time: string;
      items: Array<DietFoodItem | string>;
      alternatives?: Array<DietFoodItem | string>;
      calories: number;
      macros: { p: string; c: string; f: string };
      /** Missing on plans generated before 2026-10-14. */
      veg?: boolean;
      ingredients?: DietPlanIngredient[];
      steps?: string[];
    }[];
  };
  preferences: any;
  created_at: string;
}

/** Returns a user-scoped cache key so diet plans don't leak across accounts. */
function dietCacheKey(userId: string): string {
  return `diet-plan:${userId}`;
}

export async function getDietPlan(userId: string): Promise<DietPlan> {
  const key = dietCacheKey(userId);
  const cached = await idbGet<DietPlan>(key);
  if (cached) return cached;

  let plan: DietPlan;
  try {
    plan = await fetchWithAuth('/diet');
  } catch (error) {
    // Offline: the last plan we had, however old, instead of an error.
    if (!(error as { status?: number })?.status) {
      const stale = await idbGetStale<DietPlan>(key);
      if (stale) return stale;
    }
    throw error;
  }
  if (plan?.id) {
    await idbSet(key, plan, 24 * 60 * 60 * 1000);
  }
  return plan;
}

export async function generateDietPlan(userId: string, preferences: any): Promise<DietPlan> {
  const key = dietCacheKey(userId);
  const generated = await fetchWithAuth('/diet/generate', {
    method: 'POST',
    body: JSON.stringify({ preferences }),
  });

  if (generated?.id) {
    await idbSet(key, generated, 24 * 60 * 60 * 1000);
  }

  return generated;
}
