import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { activityFromProgress, withDeviceToday } from '@/src/features/goals/model';
import { readPhoneStepsToday } from '@/src/features/roam/motion';
import { useCachedResource } from '@/src/features/workouts/hooks';
import { getGoals, updateGoals, type Goals, type GoalsUpdate } from '@/src/lib/api/goals';
import { fetchProgressDaily, type ProgressDaily } from '@/src/lib/api/progress';
import { isProgressDaily } from '@/src/lib/api/progressShape';
import { localDateKey } from '@/src/lib/api/workoutSessions';
import { cacheKeys, cacheTTL } from '@/src/lib/cache';
import { readHealthToday, type HealthToday } from '@/src/lib/health';
import { isDefinitelyOffline } from '@/src/lib/network';
import { useAuth } from '@/src/providers/AuthProvider';

/** GET /goals: last saved copy at once (also offline), refreshed on focus; save() needs a connection. */
export function useGoals() {
  const { user } = useAuth();
  const resource = useCachedResource<Goals>(user ? cacheKeys.goals(user.id) : null, getGoals, cacheTTL.LONG);
  const { setData } = resource;
  const save = useCallback(async (update: GoalsUpdate) => {
    if (await isDefinitelyOffline()) throw new Error('You’re offline. Goals save once you’re connected.');
    const next = await updateGoals(update);
    setData(next);
    return next;
  }, [setData]);
  return { ...resource, save };
}

/** A local date's distance, calories burned and steps (GET /progress/daily for that day). */
export function useDayActivity(date: string) {
  const { user } = useAuth();
  const resource = useCachedResource<ProgressDaily>(
    user ? cacheKeys.progressDaily(user.id, date, date) : null,
    () => fetchProgressDaily(date, date),
    cacheTTL.SHORT,
    isProgressDaily,
  );
  return { day: activityFromProgress(resource.data?.days.find((d) => d.date === date)), loaded: resource.data != null, refresh: resource.refresh };
}

// How often an open screen re-reads the device's steps and calories.
const DEVICE_REFRESH_MS = 30_000;

/**
 * Today's activity toward the goals: the server day with the health store's
 * all-day steps and active energy and the phone's own step count folded in
 * (withDeviceToday). Without Apple Health the phone's steps, and calories
 * estimated from them, still count. Re-read every 30 s while the screen is open.
 */
export function useTodayActivity(weightKg: number | null = null) {
  const base = useDayActivity(localDateKey(new Date()));
  const [health, setHealth] = useState<HealthToday>({ steps: null, activeKcal: null });
  const [phoneSteps, setPhoneSteps] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const read = () => {
        readHealthToday().then((h) => {
          if (alive) setHealth(h);
        });
        readPhoneStepsToday().then((steps) => {
          if (alive) setPhoneSteps(steps);
        });
      };
      read();
      const timer = setInterval(read, DEVICE_REFRESH_MS);
      return () => {
        alive = false;
        clearInterval(timer);
      };
    }, []),
  );

  return { ...base, day: withDeviceToday(base.day, { health, phoneSteps, weightKg }) };
}
