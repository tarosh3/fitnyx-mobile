import { API_BASE_URL, InviteGateError, _invalidateBackendSessionIdCache, _resetAuthInvalidated } from '@/src/lib/api';
import { secureStorage } from '@/src/lib/secureStorage';
import { supabase } from '@/src/lib/supabase';

const SESSION_ID_KEY = 'fitnyx-session-id';
// Covers the server waking from sleep (usually 10-25 s, up to about a minute).
const REGISTER_TIMEOUT_MS = 60_000;

export async function getAuthToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw new Error('Failed to get auth session');
  }
  if (!data.session?.access_token) {
    throw new Error('Not authenticated');
  }
  return data.session.access_token;
}

let registering: Promise<string> | null = null;
// Bumped on sign-out: a registration still in flight then must not bring the
// signed-out user's session back.
let registrationEra = 0;

/** The registration in progress, if any (fetchWithAuth waits for it). */
export const pendingRegistration = (): Promise<string> | null => registering;

/**
 * Register a device session with the backend.
 * This revokes all previous sessions (enforcing single-device login).
 * Returns the session_id which must be sent as X-Session-ID on all requests.
 *
 * One at a time: each registration revokes the one before it, so parallel calls
 * (every request that hits an expired session asks for one) made the app's own
 * session look "revoked by another device" and signed the user out.
 *
 * When called during early init, pass the already-retrieved accessToken to
 * avoid a second supabase.auth.getSession() call that may race and fail.
 */
export function registerSession(accessToken?: string): Promise<string> {
  if (registering) return registering;
  const run = doRegister(registrationEra, accessToken).finally(() => {
    if (registering === run) registering = null;
  });
  registering = run;
  return run;
}

async function doRegister(era: number, accessToken?: string): Promise<string> {
  let token = accessToken;
  if (!token) {
    token = await getAuthToken();
  }

  // Token is sent only in the Authorization header — never in the body,
  // to prevent it from appearing in server request logs.
  // Bounded: app launch awaits this before hiding the splash, and a plain
  // fetch has no timeout — a stalled network or cold backend would hang the
  // splash forever. On abort the caller's "registration failed" path runs.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REGISTER_TIMEOUT_MS);
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${API_BASE_URL}/auth/session`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
    });
    text = await response.text();
  } finally {
    clearTimeout(timeout);
  }
  // Safely parse JSON — a proxy/gateway may return an HTML error page (e.g. 502)
  let result: { session_id?: string; error?: string; code?: string } | null = null;
  if (text) {
    try {
      result = JSON.parse(text);
    } catch {
      throw new Error(`API call failed: ${response.status} ${response.statusText}`);
    }
  }
  if (!response.ok) {
    // Invite gate: the account has no live access window. Typed so AuthProvider
    // and fetchWithAuth can route to the invite/expired screens.
    if (
      response.status === 403 &&
      (result?.code === 'INVITE_REQUIRED' || result?.code === 'INVITE_EXPIRED')
    ) {
      throw new InviteGateError(result?.error || 'Invite required', result.code);
    }
    const refused = new Error(result?.error || `API call failed: ${response.statusText}`) as Error & { status?: number };
    refused.status = response.status;
    throw refused;
  }
  const sessionId = result?.session_id;
  if (!sessionId) {
    throw new Error('Session registration returned no session_id');
  }
  if (era !== registrationEra) throw new Error('Signed out while signing in');
  await secureStorage.setItem(SESSION_ID_KEY, sessionId);
  _invalidateBackendSessionIdCache(sessionId);
  // A live session is back — clear the global auth-invalidation latch so
  // fetchWithAuth stops fast-failing.
  _resetAuthInvalidated();
  return sessionId;
}

/** Get the stored session ID (if any). */
export async function getSessionId(): Promise<string | null> {
  return secureStorage.getItem(SESSION_ID_KEY);
}

/** Clear the stored session ID on logout. */
export async function clearSessionId(): Promise<void> {
  registrationEra += 1;
  registering = null;
  await secureStorage.removeItem(SESSION_ID_KEY);
  _invalidateBackendSessionIdCache(null);
}

const END_SESSION_TIMEOUT_MS = 5_000;

/**
 * Ends this device's backend session on sign-out, so a copied access token
 * stops working at once. Best effort, never throws: offline, a timeout or an
 * older backend (405) just leave the session to expire on its own. Raw fetch
 * like registerSession: a failure here must not trip fetchWithAuth's
 * session-expired handling while signing out.
 */
export async function endBackendSession(): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), END_SESSION_TIMEOUT_MS);
  try {
    const sessionId = await getSessionId();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!sessionId || !token) return;
    await fetch(`${API_BASE_URL}/auth/session`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}`, 'X-Session-ID': sessionId },
      signal: controller.signal,
    });
  } catch {
    // best effort
  } finally {
    clearTimeout(timeout);
  }
}
