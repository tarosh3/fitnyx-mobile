import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getDefaultWorkoutPlans, type WorkoutPlanWithDays } from '@/src/lib/api/workoutPlans';
import { listRoutines, type Routine } from '@/src/lib/api/routines';
import { getSessionsHistory, type HistorySession } from '@/src/lib/api/workoutSessions';
import { useServerBack } from '@/src/hooks/useServerBack';
import { cacheGetStale, cacheKeys, cacheSet, cacheTTL } from '@/src/lib/cache';
import { cacheDayExercises } from '@/src/lib/db';
import { useAuth } from '@/src/providers/AuthProvider';

interface Resource<T> {
  data: T | null;
  loading: boolean;
  /** True when the last refresh failed and `data` is the cached copy (or null). */
  failed: boolean;
  refresh: () => Promise<void>;
  setData: (next: T) => void;
}

// Several cards on one screen can read the same resource (Home asks for /plan,
// /goals and /programs/active more than once): fetches that start together on
// focus share one request. refresh() always asks again, so a change is never
// answered by a request that left before it.
const SHARE_MS = 500;
const focusFetches = new Map<string, { at: number; promise: Promise<unknown> }>();
function sharedFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const running = focusFetches.get(key);
  if (running && Date.now() - running.at < SHARE_MS) return running.promise as Promise<T>;
  const entry = { at: Date.now(), promise: fetcher() as Promise<unknown> };
  focusFetches.set(key, entry);
  const done = () => { if (focusFetches.get(key) === entry) focusFetches.delete(key); };
  entry.promise.then(done, done);
  return entry.promise as Promise<T>;
}

/**
 * Cached data for a Workouts screen: shows the last saved copy at once (also
 * offline — cache TTL is freshness, not lifetime), then refetches and saves.
 * Refetches whenever the screen comes back into focus, and after a failed load
 * once the server answers again.
 */
export function useCachedResource<T>(key: string | null, fetcher: () => Promise<T>, ttl: number): Resource<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!key) return;
    let alive = true;
    cacheGetStale<T>(key).then((cached) => {
      if (alive && cached != null) setDataState((prev) => prev ?? cached);
    });
    return () => {
      alive = false;
    };
  }, [key]);

  const load = useCallback(async (share: boolean) => {
    if (!key) return;
    try {
      const fresh = await (share ? sharedFetch(key, fetcherRef.current) : fetcherRef.current());
      setDataState(fresh);
      setFailed(false);
      cacheSet(key, fresh, ttl).catch(() => undefined);
    } catch {
      // Offline or server error: keep showing the cached copy.
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [key, ttl]);
  const refresh = useCallback(() => load(false), [load]);

  useFocusEffect(
    useCallback(() => {
      load(true);
    }, [load]),
  );
  useServerBack(refresh, failed);

  const setData = useCallback(
    (next: T) => {
      setDataState(next);
      if (key) cacheSet(key, next, ttl).catch(() => undefined);
    },
    [key, ttl],
  );

  return { data, loading: loading && data == null, failed, refresh, setData };
}

/** The routines, with each one's exercises saved so it can also be started with no connection. */
async function listRoutinesForOffline(): Promise<Routine[]> {
  const routines = await listRoutines();
  routines.forEach((r) => { cacheDayExercises(r.day_id, r.exercises ?? []).catch(() => undefined); });
  return routines;
}

export function useRoutines() {
  const { user } = useAuth();
  return useCachedResource<Routine[]>(user ? cacheKeys.routines(user.id) : null, listRoutinesForOffline, cacheTTL.LONG);
}

export function useWorkoutHistory(limit = 50) {
  const { user } = useAuth();
  return useCachedResource<HistorySession[]>(
    user ? cacheKeys.workoutHistory(user.id) : null,
    async () => (await getSessionsHistory(1, limit)).data ?? [],
    cacheTTL.MEDIUM,
  );
}

/** Ready-made programs (system plans with their days and exercises). */
export function usePrograms() {
  return useCachedResource<WorkoutPlanWithDays[]>(
    cacheKeys.programs,
    async () => ((await getDefaultWorkoutPlans()).data ?? []).filter((p) => p.days?.some((d) => d.exercises?.length)),
    cacheTTL.DAY,
  );
}
