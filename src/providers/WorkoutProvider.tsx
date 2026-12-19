import { drainNativeWorkoutControls, subscribeNativeWorkoutControls } from '@/src/lib/nativeWorkoutControls';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { useNetworkStatus } from '@/src/hooks/useNetworkStatus';
import { isAuthError } from '@/src/lib/api';
import { syncWorkoutToHealth } from '@/src/lib/health';
import {
  getActiveSession,
  ActiveSessionResponse,
  WorkoutSession,
} from '@/src/lib/api/workoutSessions';
import {
  offlinePauseSession,
  offlineResumeSession,
  offlineFinishSession,
  offlineAbandonSession,
  offlineGetSession,
} from '@/src/lib/offline/offlineApi';
import {
  getActiveOfflineSessionId,
  getOfflineSession,
  isOfflineId,
  persistSessionState,
  setActiveOfflineSessionId,
} from '@/src/lib/offline/offlineStore';
import { onOfflineSync } from '@/src/lib/offline/syncEngine';
import { onServerBack } from '@/src/lib/serverStatus';
import * as WorkoutNotification from '@/src/lib/workoutNotification';
import { progressKey, retentionMetricsKey } from '@/src/hooks/queryKeys';
import { useAuth } from '@/src/providers/AuthProvider';
import { elapsedForSession } from '@/src/lib/workoutNotificationState';
import { useWorkoutNotifications } from '@/src/hooks/useWorkoutNotifications';
import { WorkoutOverlayProvider } from '@/src/providers/WorkoutOverlayProvider';

// --- Timer context (changes every second — only subscribe if you need the live timer) ---

interface WorkoutTimerContextType {
  elapsedTime: number;
  formatTime: (seconds: number) => string;
}

const WorkoutTimerContext = createContext<WorkoutTimerContextType | undefined>(undefined);

// --- Main workout context (changes only on session state transitions) ---

interface WorkoutContextType {
  activeSession: WorkoutSession | null;
  loading: boolean;
  refreshActiveSession: () => Promise<void>;
  setActiveSession: (session: WorkoutSession | null) => void;
  pauseActiveSession: () => Promise<void>;
  resumeActiveSession: () => Promise<void>;
  finishActiveSession: () => Promise<void>;
  abandonActiveSession: () => Promise<void>;
}

const WorkoutContext = createContext<WorkoutContextType | undefined>(undefined);

const formatTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export function WorkoutProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { isOnline } = useNetworkStatus();
  const [activeSession, setActiveSession] = useState<WorkoutSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [elapsedTime, setElapsedTime] = useState(0);
  const notificationInitialized = useRef(false);
  const timerActionPending = useRef(false);

  // Initialize notification channel on mount
  useEffect(() => {
    if (!notificationInitialized.current) {
      notificationInitialized.current = true;
      WorkoutNotification.initialize().catch((error) => console.warn('Workout controls unavailable', error));
    }
  }, []);

  const refreshActiveSession = useCallback(async () => {
    if (!user) {
      setActiveSession(null);
      setElapsedTime(0);
      setLoading(false);
      return;
    }

    try { await drainNativeWorkoutControls(); }
    catch (error) {
      // Keep the native timer authoritative until its journal can be applied.
      console.warn('Workout controls waiting to sync', error);
      return;
    }

    // Try API first if online
    if (isOnline) {
      try {
        const response: ActiveSessionResponse = await getActiveSession();
        if (response.active && response.session) {
          setActiveSession(response.session);
          // Persist for crash recovery
          persistSessionState(response.session, response.exercise_logs || []).catch(() => {});
        } else {
          // Check for offline-started session that hasn't synced yet. A real
          // (server) id here is stale — the server just said it isn't active
          // (e.g. finished from the notification while backgrounded) — so drop
          // the pointer instead of resurrecting it.
          const offlineId = await getActiveOfflineSessionId();
          if (offlineId && isOfflineId(offlineId)) {
            const offlineSession = await getOfflineSession(offlineId);
            if (offlineSession && (offlineSession.status === 'in_progress' || offlineSession.status === 'paused')) {
              setActiveSession(offlineSession);
              setLoading(false);
              return;
            }
          } else if (offlineId) {
            await setActiveOfflineSessionId(null);
          }
          setActiveSession(null);
          setElapsedTime(0);
        }
        setLoading(false);
        return;
      } catch (error) {
        if (isAuthError(error)) {
          // Signed out elsewhere — the global handler is redirecting. Stop quietly.
          setLoading(false);
          return;
        }
        console.warn('Failed to fetch active session', error);
        // On API failure, don't clear the active session — fall through to offline fallback
      }
    }

    // Offline fallback: check persisted offline session
    try {
      const offlineId = await getActiveOfflineSessionId();
      if (offlineId) {
        const offlineSession = await getOfflineSession(offlineId);
        if (offlineSession && (offlineSession.status === 'in_progress' || offlineSession.status === 'paused')) {
          setActiveSession(offlineSession);
        } else {
          setActiveSession(null);
          setElapsedTime(0);
        }
      } else {
        setActiveSession(null);
        setElapsedTime(0);
      }
    } catch {
      // Ignore offline store errors
    } finally {
      setLoading(false);
    }
  }, [user, isOnline]);

  useEffect(() => {
    refreshActiveSession();
  }, [refreshActiveSession]);

  useEffect(() => subscribeNativeWorkoutControls(() => { void refreshActiveSession(); }), [refreshActiveSession]);

  // Auto-close a session left running for 12 hours (forgot to tap Finish)
  const MAX_SESSION_SECONDS = 12 * 60 * 60;
  const autoAbandonTriggered = useRef(false);

  // Timer logic
  useEffect(() => {
    if (!activeSession) {
      setElapsedTime(0);
      autoAbandonTriggered.current = false;
      return;
    }

    const updateElapsed = () => {
      if (activeSession.status === 'paused') {
        setElapsedTime(activeSession.total_duration_sec);
        return;
      }

      const total = elapsedForSession(activeSession);
      setElapsedTime(total);

      // Auto-close if the session exceeds 12 hours
      if (total >= MAX_SESSION_SECONDS && !autoAbandonTriggered.current) {
        autoAbandonTriggered.current = true;
        autoCloseStaleSession().catch((err) =>
          console.error('Auto-close after 12h failed', err)
        );
      }
    };

    updateElapsed();

    if (activeSession.status === 'paused') return;
    const interval = setInterval(updateElapsed, 1000);

    return () => clearInterval(interval);
  }, [activeSession]);

  // Refresh session state when app returns to foreground (handles background notification actions)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && user) {
        refreshActiveSession();
      }
    });
    return () => subscription.remove();
  }, [activeSession?.id, refreshActiveSession]);

  // A session started offline just synced: pick up its server copy (and id)
  // so the timer, notification and session screen follow the real session.
  useEffect(() => onOfflineSync(() => refreshActiveSession()), [refreshActiveSession]);
  useEffect(() => onServerBack(() => { if (user) refreshActiveSession(); }), [user, refreshActiveSession]);

  // A workout just ended — finished or abandoned, in the app, from the
  // notification or on another device: Home's streak, weekly stats, heatmap
  // and XP all come from the dashboard query, so refresh it now instead of
  // showing the pre-workout numbers until its staleTime runs out.
  const endedSessionId = useRef<string | null>(null);
  useEffect(() => {
    if (activeSession) {
      endedSessionId.current = activeSession.id;
      return;
    }
    if (endedSessionId.current && user?.id) {
      endedSessionId.current = null;
      queryClient.invalidateQueries({ queryKey: retentionMetricsKey(user.id) });
      queryClient.invalidateQueries({ queryKey: progressKey });
    }
  }, [activeSession, user?.id, queryClient]);

  // Poll for active session only when one is in progress (skip when offline or no session)
  useEffect(() => {
    if (!user || !isOnline || !activeSession) return;
    const interval = setInterval(refreshActiveSession, 60000);
    return () => clearInterval(interval);
  }, [user, isOnline, !!activeSession, refreshActiveSession]);

  const pauseActiveSessionInternal = async () => {
    if (!activeSession || activeSession.status !== 'in_progress' || timerActionPending.current) return;
    timerActionPending.current = true;
    const previousSession = activeSession;

    // Optimistic update: immediately reflect paused state in the UI
    const optimistic: WorkoutSession = {
      ...activeSession,
      status: 'paused',
      paused_at: new Date().toISOString(),
      total_duration_sec: elapsedForSession(activeSession),
    };
    setActiveSession(optimistic);

    try {
      const confirmed = await offlinePauseSession(activeSession.id);
      setActiveSession(confirmed); // Sync with server-confirmed state
    } catch (error) {
      setActiveSession(previousSession); // Revert on failure
      if (isAuthError(error)) return; // signed out elsewhere — handled globally
      console.warn('Failed to pause session', error);
      throw error;
    } finally { timerActionPending.current = false; }
  };

  const resumeActiveSessionInternal = async () => {
    if (!activeSession || activeSession.status !== 'paused' || timerActionPending.current) return;
    timerActionPending.current = true;
    const previousSession = activeSession;

    // Optimistic update: immediately reflect resumed state in the UI
    const optimistic: WorkoutSession = {
      ...activeSession,
      status: 'in_progress',
      last_resumed_at: new Date().toISOString(),
      paused_at: undefined,
    };
    setActiveSession(optimistic);

    try {
      const confirmed = await offlineResumeSession(activeSession.id);
      setActiveSession(confirmed); // Sync with server-confirmed state
    } catch (error) {
      setActiveSession(previousSession); // Revert on failure
      if (isAuthError(error)) return; // signed out elsewhere — handled globally
      console.warn('Failed to resume session', error);
      throw error;
    } finally { timerActionPending.current = false; }
  };

  const finishActiveSessionInternal = async () => {
    if (!activeSession) return;
    const finished = activeSession;
    try {
      const done = await offlineFinishSession(finished.id);
      // Mirror to Apple Health / Health Connect (best-effort; no-op unless the
      // user enabled it). Duration is the elapsed time, not the possibly-stale
      // stored value. kcal is scored by the server at finish: the open session
      // never has it, so it comes from the finish response (null offline).
      syncWorkoutToHealth({
        started_at: finished.started_at,
        total_duration_sec: elapsedForSession(finished),
        kcal: done?.kcal ?? finished.kcal,
      }).catch(() => undefined);
      setActiveSession(null);
      await WorkoutNotification.dismiss();
    } catch (error) {
      if (isAuthError(error)) return; // signed out elsewhere — handled globally
      console.error('Failed to finish session', error);
      throw error;
    }
  };

  const abandonActiveSessionInternal = async () => {
    if (!activeSession) return;
    try {
      await offlineAbandonSession(activeSession.id);
      setActiveSession(null);
      await WorkoutNotification.dismiss();
    } catch (error) {
      if (isAuthError(error)) return; // signed out elsewhere — handled globally
      console.error('Failed to abandon session', error);
      throw error;
    }
  };

  // A session still running after 12h means the user forgot to finish it.
  // Abandoning threw the whole workout out of history and streaks; instead
  // finish it at the time of its last logged set (so duration/calories aren't
  // 12h). Only abandon when nothing was logged, or the server refuses the
  // finish (e.g. the last set is beyond its 7-day timestamp window).
  const autoCloseStaleSession = async () => {
    if (!activeSession) return;
    const session = activeSession;

    let lastSetAt = 0;
    try {
      const { exercise_logs } = await offlineGetSession(session.id);
      for (const log of exercise_logs || []) {
        const t = new Date(log.created_at).getTime();
        if (Number.isFinite(t) && t > lastSetAt) lastSetAt = t;
      }
    } catch {
      // No logs available — treat as an empty session.
    }

    if (lastSetAt > 0) {
      // Finishing before the last resume would make the server reject it.
      const floor = new Date(session.last_resumed_at || session.started_at).getTime();
      try {
        await offlineFinishSession(session.id, new Date(Math.max(lastSetAt, floor)).toISOString());
        setActiveSession(null);
        await WorkoutNotification.dismiss();
        return;
      } catch (error) {
        if (isAuthError(error)) return;
        console.warn('Auto-finish of stale session failed, abandoning instead', error);
      }
    }
    await abandonActiveSessionInternal();
  };

  const pauseActiveSession = useCallback(async () => {
    await pauseActiveSessionInternal();
  }, [activeSession]);

  const resumeActiveSession = useCallback(async () => {
    await resumeActiveSessionInternal();
  }, [activeSession]);

  const finishActiveSession = useCallback(async () => {
    await finishActiveSessionInternal();
  }, [activeSession]);

  const abandonActiveSession = useCallback(async () => {
    await abandonActiveSessionInternal();
  }, [activeSession]);

  useWorkoutNotifications({ activeSession, loading, pause: pauseActiveSession, resume: resumeActiveSession });

  // Main context value — only changes on session state transitions, NOT every second
  const value = useMemo(
    () => ({
      activeSession,
      loading,
      refreshActiveSession,
      setActiveSession,
      pauseActiveSession,
      resumeActiveSession,
      finishActiveSession,
      abandonActiveSession,
    }),
    [activeSession, loading, refreshActiveSession, pauseActiveSession, resumeActiveSession, finishActiveSession, abandonActiveSession]
  );

  // Timer context value — changes every second, only consumed by components that display the timer
  const timerValue = useMemo(
    () => ({ elapsedTime, formatTime }),
    [elapsedTime]
  );

  return (
    <WorkoutContext.Provider value={value}>
      <WorkoutTimerContext.Provider value={timerValue}>
        <WorkoutOverlayProvider>{children}</WorkoutOverlayProvider>
      </WorkoutTimerContext.Provider>
    </WorkoutContext.Provider>
  );
}

export function useWorkout() {
  const context = useContext(WorkoutContext);
  if (!context) {
    throw new Error('useWorkout must be used within WorkoutProvider');
  }
  return context;
}

export function useWorkoutTimer() {
  const context = useContext(WorkoutTimerContext);
  if (!context) {
    throw new Error('useWorkoutTimer must be used within WorkoutProvider');
  }
  return context;
}
