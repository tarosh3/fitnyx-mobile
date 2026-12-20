import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Sentry from '@sentry/react-native';
import { isAuthRetryableFetchError, type User } from '@supabase/supabase-js';
import { usePathname, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { useNetworkStatus } from '@/src/hooks/useNetworkStatus';
import { _registerAuthFailureHandler, isAuthError, isInviteGateError, saveMetric } from '@/src/lib/api';
import { clearSessionId, endBackendSession, getSessionId, registerSession } from '@/src/lib/api/auth';
import { getOnboardingStatus } from '@/src/lib/api/onboarding';
import { getProfile, type UserProfile } from '@/src/lib/api/users';
import { cacheClear, cacheGet, cacheGetStale, cacheKeys, cacheSet, cacheTTL } from '@/src/lib/cache';
import { clearOfflineQueue, getOfflineQueue } from '@/src/lib/cache/indexeddb';
import { clearAllOfflineData } from '@/src/lib/offline/offlineStore';
import { clearAllReminders } from '@/src/lib/reminders';
import { syncBackup } from '@/src/lib/backup';
import { clearAllWaterData } from '@/src/lib/water';
import { processOfflineQueue } from '@/src/lib/offline/syncEngine';
import { syncCatalog } from '@/src/lib/offline/catalogCache';
import { AUTH_DEADLINE_MS, DEADLINE, withDeadline } from '@/src/lib/deadline';
import { isDefinitelyOffline } from '@/src/lib/network';
import { getStoredSession, getStoredUser, supabase } from '@/src/lib/supabase';

// Durable key that persists indefinitely (not subject to TTL expiry)
const ONBOARDING_DONE_KEY = 'fitnyx:onboarding-complete';

// Outcome of backend session registration: 'ok' also covers already-registered;
// the invite states park the user on the gate screens.
type GateStatus = 'ok' | 'failed' | 'invite_required' | 'invite_expired';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
  openAuth: (mode: 'login' | 'signup') => void;
  closeAuth: () => void;
  isAuthOpen: boolean;
  authMode: 'login' | 'signup';
  onboardingComplete: boolean;
  markOnboardingComplete: () => void;
  avatarUrl: string | null;
  userProfile: UserProfile | null;
  /** After the profile is saved: every screen (Home avatar, header) shows the new data right away. */
  profileUpdated: (profile: UserProfile) => void;
  /** Called by the invite screens after a successful redeem + re-registration. */
  onInviteRedeemed: () => Promise<void>;
}

const ONBOARDING_EXEMPT_PATHS = [
  '/onboarding',
  '/auth/callback',
  '/email-verified',
  '/update-password',
  '/verification-failed',
  '/privacy-policy',
  '/terms-of-service',
  '/delete-account',
  '/login',
  '/signup',
  '/invite',
  '/access-expired',
];

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Deliberate sign-out: stop GPS and drop any in-progress Roam. Lazy require keeps the native location modules out of
// this provider's import graph (and its tests).
async function clearRoamOnSignOut(): Promise<void> {
  try {
    const { stopLocationUpdates } = require('@/src/features/roam/tracking') as typeof import('@/src/features/roam/tracking');
    const { clearRecording } = require('@/src/features/roam/recordingStore') as typeof import('@/src/features/roam/recordingStore');
    await stopLocationUpdates();
    await clearRecording();
    const { syncRoamNotification } = require('@/src/features/roam/notifications') as typeof import('@/src/features/roam/notifications');
    await syncRoamNotification(true);
  } catch {
    // best-effort
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isOnline } = useNetworkStatus();

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  // Non-null while the backend refuses a session pending invite redemption.
  // Drives the re-park effect below so the user can't wander off the gate
  // screens (hardware back, deep links, stale nav history).
  const [inviteGate, setInviteGate] = useState<'invite_required' | 'invite_expired' | null>(null);
  const [onboardingComplete, setOnboardingComplete] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  // Mirrors user?.id for the once-registered auth listener (its closure would
  // otherwise only ever see the initial null user).
  const currentUserIdRef = useRef<string | null>(null);
  useEffect(() => {
    currentUserIdRef.current = user?.id ?? null;
  }, [user]);

  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');

  const checkOnboarding = async (currentUser: User | null): Promise<boolean> => {
    if (!currentUser) {
      setOnboardingComplete(false);
      return false;
    }

    // 1. Check durable (permanent) AsyncStorage flag first — survives TTL expiry
    const durableKey = `${ONBOARDING_DONE_KEY}:${currentUser.id}`;
    const durableValue = await AsyncStorage.getItem(durableKey).catch(() => null);
    const durableComplete = durableValue === 'true';

    const key = cacheKeys.onboardingStatus(currentUser.id);
    const fetchStatus = async () => {
      const status = await getOnboardingStatus();
      setOnboardingComplete(status.onboarding_complete);
      await cacheSet(key, { complete: status.onboarding_complete }, cacheTTL.MEDIUM);
      if (status.onboarding_complete) {
        await AsyncStorage.setItem(durableKey, 'true').catch(() => undefined);
      }
      return status.onboarding_complete;
    };

    // Finished on this phone before: open the app now and check in the background.
    // Waiting kept the splash up for as long as the server took to wake.
    if (durableComplete) {
      setOnboardingComplete(true);
      fetchStatus().catch(() => undefined);
      return true;
    }

    // 2. Check TTL cache (fast, in-memory + AsyncStorage)
    const cached = await cacheGet<{ complete: boolean }>(key);

    if (cached !== null) {
      setOnboardingComplete(cached.complete);
      fetchStatus().catch(() => undefined);
      return cached.complete;
    }

    // 3. Ask the server. If it's slow or down, go to onboarding: that screen waits
    //    for it, retries, and sends an already-onboarded user home.
    const status = await withDeadline(fetchStatus().catch(() => false), AUTH_DEADLINE_MS);
    if (status === true) return true;
    setOnboardingComplete(false);
    return false;
  };

  const applyProfile = (profile: UserProfile) => {
    setUserProfile(profile);
    setAvatarUrl(profile.avatar_url ?? null);
  };

  const profileUpdated = useCallback((profile: UserProfile) => {
    applyProfile(profile);
    if (profile.id) cacheSet(cacheKeys.userProfile(profile.id), profile, cacheTTL.DAY).catch(() => undefined);
  }, []);

  const fetchUserProfile = async (userId: string) => {
    const cacheKey = cacheKeys.userProfile(userId);
    const cached = await cacheGetStale<UserProfile>(cacheKey);

    if (cached) {
      applyProfile(cached);
      getProfile()
        .then((profile) => {
          applyProfile(profile);
          cacheSet(cacheKey, profile, cacheTTL.DAY);
        })
        .catch(() => undefined);
      return;
    }

    try {
      const profile = await getProfile();
      applyProfile(profile);
      cacheSet(cacheKey, profile, cacheTTL.DAY);
    } catch (error) {
      if (isAuthError(error)) return; // signed out elsewhere — handled globally
      console.warn('Failed to load profile', error);
    }
  };

  // Redirect to onboarding if needed (reacts to path changes). Gated users are
  // excluded — the invite re-park effect owns their navigation.
  useEffect(() => {
    if (!loading && user && !inviteGate && !onboardingComplete && !ONBOARDING_EXEMPT_PATHS.includes(pathname)) {
      router.replace('/onboarding');
    }
  }, [pathname, loading, user, onboardingComplete, inviteGate]);

  // Pin gated users to their gate screen. Navigating only when the pathname
  // differs also prevents remount churn when TOKEN_REFRESHED re-triggers the
  // gate while the user is already parked (mid-typed code would be wiped).
  useEffect(() => {
    if (loading || !user || !inviteGate) return;
    const target = inviteGate === 'invite_expired' ? '/access-expired' : '/invite';
    if (pathname !== target) {
      router.replace(target);
    }
  }, [pathname, loading, user, inviteGate]);

  // Initialize auth and listen for state changes (runs once)
  // A single in-flight promise dedupes concurrent registerSession calls so
  // initialize() + onAuthStateChange (TOKEN_REFRESHED) can't both register
  // and end up with two backend sessions.
  const registrationInFlightRef = useRef<Promise<GateStatus> | null>(null);

  // Guards the global auth-failure handler so parallel 401s during boot drive
  // exactly one sign-out + redirect. Reset to false on each successful sign-in.
  const authFailureHandledRef = useRef(false);

  const ensureSessionRegistered = async (accessToken?: string | null): Promise<GateStatus> => {
    if (!accessToken) return 'failed';
    if (registrationInFlightRef.current) {
      return registrationInFlightRef.current;
    }
    const existing = await getSessionId();
    if (existing) return 'ok';

    const task = (async (): Promise<GateStatus> => {
      try {
        await registerSession(accessToken);
        return 'ok';
      } catch (e) {
        // Invite gate: the backend refuses a session until a code is redeemed
        // (or a fresh one, when access expired). Surfaced so callers route to
        // the gate screens instead of proceeding into 401 churn.
        if (isInviteGateError(e)) {
          return e.code === 'INVITE_EXPIRED' ? 'invite_expired' : 'invite_required';
        }
        console.warn('Session registration failed:', e);
        return 'failed';
      }
    })();
    registrationInFlightRef.current = task;
    try {
      return await task;
    } finally {
      registrationInFlightRef.current = null;
    }
  };

  // Shared handling for a gated registration: keep the Supabase user (their
  // JWT is required to redeem), skip profile/onboarding fetches (they would
  // just 401 against the missing backend session). Navigation happens in the
  // re-park effect, driven by the inviteGate state set here.
  const routeToGate = (gate: 'invite_required' | 'invite_expired', currentUser: User) => {
    Sentry.setUser({ id: currentUser.id });
    setUser(currentUser);
    setInviteGate(gate);
  };

  useEffect(() => {
    const isRefreshTokenError = (err: unknown): boolean => {
      const msg = (err as { message?: string })?.message ?? '';
      return (
        msg.includes('Invalid Refresh Token') ||
        msg.includes('Refresh Token Not Found') ||
        msg.includes('refresh_token_not_found') ||
        msg.includes('invalid_grant')
      );
    };

    const clearStaleSession = async () => {
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // ignore — best-effort wipe
      }
      await clearSessionId().catch(() => undefined);
      // Forced sign-outs (revoked session, dead refresh token) must purge the
      // same local data as a manual sign-out — otherwise the next account on
      // this device inherits the previous user's caches, water log, reminders.
      await cacheClear().catch(() => undefined);
      await clearAllOfflineData().catch(() => undefined);
      await clearOfflineQueue().catch(() => undefined);
      await clearAllWaterData().catch(() => undefined);
      await clearAllReminders().catch(() => undefined);
      // Not clearRoamOnSignOut(): a forced sign-out mid-run must not delete
      // the user's unsaved Roam. It's scoped to their account
      // (getRecordingFor), so it reappears only if they sign back in.
    };

    // Offline launch with an expired access token: the refresh can't reach
    // Supabase, which keeps the session and refreshes it once the network is
    // back (TOKEN_REFRESHED). Open the app for the stored user instead of
    // treating them as signed out — screens fall back to cached data.
    const startOffline = async (offlineUser: User | null) => {
      if (!offlineUser) {
        setUser(null);
        return;
      }
      Sentry.setUser({ id: offlineUser.id });
      setInviteGate(null);
      setUser(offlineUser);
      fetchUserProfile(offlineUser.id);
      await checkOnboarding(offlineUser);
    };

    const initialize = async () => {
      try {
        // Offline launch: open straight from the stored session. getSession()
        // would retry an expired token's refresh for ~30 s first (a minute-long
        // spinner); Supabase refreshes it once the network is back.
        if (await isDefinitelyOffline()) {
          const stored = await getStoredSession();
          if (stored?.user) {
            await startOffline(stored.user);
            return;
          }
        }

        // Connected but hanging (weak signal, DNS down): open from the stored
        // session after a few seconds. The pending refresh still finishes when
        // the network recovers, and a dead session then signs out as usual.
        const lookup = await withDeadline(supabase.auth.getSession(), AUTH_DEADLINE_MS);
        if (lookup === DEADLINE) {
          await startOffline(await getStoredUser());
          return;
        }
        const {
          data: { session: storedSession },
          error: getError,
        } = lookup;

        if (isAuthRetryableFetchError(getError)) {
          await startOffline(await getStoredUser());
          return;
        }

        if (getError) {
          if (isRefreshTokenError(getError)) {
            await clearStaleSession();
            setUser(null);
            router.replace('/login');
            return;
          }
          throw getError;
        }

        if (!storedSession) {
          setUser(null);
          return;
        }

        // Stored session exists. Verify the refresh token is still valid by
        // forcing a refresh now. If the token chain is broken, surface it
        // immediately rather than failing later inside every API call.
        const nowSec = Math.floor(Date.now() / 1000);
        const accessExpired = storedSession.expires_at ? storedSession.expires_at - nowSec < 60 : true;
        let workingSession = storedSession;
        if (accessExpired) {
          const refresh = await withDeadline(supabase.auth.refreshSession(), AUTH_DEADLINE_MS);
          if (refresh === DEADLINE) {
            await startOffline(storedSession.user);
            return;
          }
          const { data: { session: refreshed }, error: refreshErr } = refresh;
          if (isAuthRetryableFetchError(refreshErr)) {
            await startOffline(storedSession.user);
            return;
          }
          if (refreshErr || !refreshed) {
            await clearStaleSession();
            setUser(null);
            router.replace('/login');
            return;
          }
          workingSession = refreshed;
        }

        const currentUser = workingSession.user;
        // Don't hold the splash for a sleeping server: past the deadline the app
        // opens and requests wait for this same registration (fetchWithAuth).
        const gate = await withDeadline(ensureSessionRegistered(workingSession.access_token), AUTH_DEADLINE_MS);
        if (gate === 'invite_required' || gate === 'invite_expired') {
          routeToGate(gate, currentUser);
          return;
        }
        // id only — never send email to Sentry (privacy-label liability)
        Sentry.setUser({ id: currentUser.id });
        authFailureHandledRef.current = false; // fresh session — re-arm the failure handler
        setInviteGate(null);
        setUser(currentUser);
        fetchUserProfile(currentUser.id);
        await checkOnboarding(currentUser);
      } catch (error) {
        if (isRefreshTokenError(error)) {
          await clearStaleSession();
          setUser(null);
          router.replace('/login');
        } else {
          console.error('Auth check failed', error);
        }
      } finally {
        setLoading(false);
      }
    };

    // Allow deep modules (fetchWithAuth) to trigger forced sign-out when
    // they discover the session is gone or refresh has failed.
    _registerAuthFailureHandler((reason) => {
      // Only the first failure drives sign-out + redirect; parallel 401s during
      // boot would otherwise each clear state and re-navigate.
      if (authFailureHandledRef.current) return;
      authFailureHandledRef.current = true;

      // Invite gate reasons: do NOT sign out locally — the Supabase JWT is
      // exactly what the gate screens need to redeem a code. Setting the gate
      // state parks them via the re-park effect.
      if (reason === 'invite_required' || reason === 'invite_expired') {
        setInviteGate(reason);
        setLoading(false);
        return;
      }

      clearStaleSession().finally(() => {
        setUser(null);
        setOnboardingComplete(false);
        setAvatarUrl(null);
        setUserProfile(null);
        setLoading(false);
        router.replace(reason ? `/login?reason=${reason}` : '/login');
      });
    });

    initialize();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      // INITIAL_SESSION is handled by initialize() above — skip it here
      // to avoid a race where setUser triggers child providers before
      // the backend session ID is registered.
      if (event === 'INITIAL_SESSION') return;

      if (event === 'SIGNED_OUT') {
        Sentry.setUser(null);
        setUser(null);
        setInviteGate(null);
        setOnboardingComplete(false);
        setAvatarUrl(null);
        setUserProfile(null);
        setLoading(false);
        return;
      }

      const currentUser = session?.user ?? null;

      // Routine hourly/on-resume refresh for the user already in the app with a
      // registered backend session: nothing to re-check. Flipping loading here
      // unmounted Home/Dashboard behind a spinner on every refresh.
      if (
        event === 'TOKEN_REFRESHED' &&
        currentUser &&
        currentUser.id === currentUserIdRef.current &&
        (await getSessionId())
      ) {
        return;
      }

      if (currentUser && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
        setLoading(true);
        try {
          const gate = await ensureSessionRegistered(session?.access_token);
          if (gate === 'invite_required' || gate === 'invite_expired') {
            routeToGate(gate, currentUser);
            return;
          }
          // id only — never send email to Sentry (privacy-label liability)
          Sentry.setUser({ id: currentUser.id });
          authFailureHandledRef.current = false; // fresh session — re-arm the failure handler
          setInviteGate(null);
          setUser(currentUser);
          fetchUserProfile(currentUser.id);
          await checkOnboarding(currentUser);
        } finally {
          setLoading(false);
        }
      } else {
        setUser(currentUser);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!loading) {
      SplashScreen.hideAsync();
    }
  }, [loading]);

  useEffect(() => {
    const syncOffline = async () => {
      if (!user || !isOnline) return;

      try {
        const queue = await getOfflineQueue();
        if (!queue.length) return;

        const result = await processOfflineQueue();
        if (result.failed > 0) {
          console.warn(`Offline sync: ${result.processed} synced, ${result.failed} failed`);
        }
      } catch (error) {
        console.warn('Offline sync failed', error);
      }
    };

    syncOffline();
  }, [isOnline, user]);

  // Warm the offline exercise catalog once per launch, so local/offline search
  // and browse work even if the user never opens the Exercises tab online.
  const catalogSyncedRef = useRef(false);
  useEffect(() => {
    if (!user) { catalogSyncedRef.current = false; return; }
    if (!isOnline || !onboardingComplete || catalogSyncedRef.current) return;
    catalogSyncedRef.current = true;
    // Already synced today: ~10 requests saved on every launch. The Exercises tab
    // still refreshes it when opened.
    cacheGet(cacheKeys.exerciseCatalog)
      .then((saved) => (saved ? null : syncCatalog()))
      .catch(() => undefined);
  }, [isOnline, user, onboardingComplete]);

  const signOut = async () => {
    // Signing out deletes the offline queue: send what's still waiting first.
    await processOfflineQueue().catch(() => undefined);
    // Water and reminders are wiped below; the server keeps the copy.
    if (user?.id) await syncBackup(user.id);
    // End the backend session while the token still works (best effort).
    await endBackendSession();
    // Supabase first. Offline its sign-out fails and keeps the session —
    // wiping before it left a still-signed-in user (back on next launch) with
    // their unsynced workouts deleted. Throws so callers can say so.
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    // Clear durable onboarding flag for this user before wiping state
    if (user?.id) {
      await AsyncStorage.removeItem(`${ONBOARDING_DONE_KEY}:${user.id}`).catch(() => undefined);
    }
    await clearSessionId();
    await cacheClear();
    await clearAllOfflineData();
    await clearOfflineQueue();
    await clearAllWaterData().catch(() => undefined);
    await clearAllReminders().catch(() => undefined);
    await clearRoamOnSignOut();
    setUser(null);
    router.replace('/');
  };

  const openAuth = (mode: 'login' | 'signup') => {
    setAuthMode(mode);
    setIsAuthOpen(true);
    router.push(mode === 'login' ? '/login' : '/signup');
  };

  const closeAuth = () => {
    setIsAuthOpen(false);
  };

  const markOnboardingComplete = () => {
    setOnboardingComplete(true);
    if (user?.id) {
      const durableKey = `${ONBOARDING_DONE_KEY}:${user.id}`;
      AsyncStorage.setItem(durableKey, 'true').catch(() => undefined);
      const cacheKey = cacheKeys.onboardingStatus(user.id);
      cacheSet(cacheKey, { complete: true }, cacheTTL.MEDIUM).catch(() => undefined);
      // The profile was loaded at sign-in, before onboarding set the username
      // (and name): reload it, or Home and the profile keep the old one.
      getProfile().then(profileUpdated).catch(() => undefined);
    }
  };

  // After the invite screens redeem a code and re-register the session:
  // clear the gate (so the re-park effect stands down), re-arm the failure
  // handler, load what the gate skipped, and enter the app.
  const onInviteRedeemed = async () => {
    setInviteGate(null);
    authFailureHandledRef.current = false;
    const currentUser = user;
    if (!currentUser) {
      router.replace('/login');
      return;
    }
    fetchUserProfile(currentUser.id);
    const complete = await checkOnboarding(currentUser);
    router.replace(complete ? '/' : '/onboarding'); // Home is the app's start screen
  };

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      loading,
      signOut,
      openAuth,
      closeAuth,
      isAuthOpen,
      authMode,
      onboardingComplete,
      markOnboardingComplete,
      avatarUrl,
      userProfile,
      profileUpdated,
      onInviteRedeemed,
    }),
    [user, loading, onboardingComplete, avatarUrl, userProfile, isAuthOpen, authMode]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
