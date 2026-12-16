import { useCallback, useMemo, useRef, useState } from 'react';

import { useFeatureFlag } from '@/src/features/appConfig/store';
import { useCachedResource } from '@/src/features/workouts/hooks';
import { useReturnRefresh } from '@/src/hooks/useReturnRefresh';
import { getSquad, type SquadState } from '@/src/lib/api/squads';
import { localDateKey } from '@/src/lib/api/workoutSessions';
import { cacheKeys, cacheTTL } from '@/src/lib/cache';
import { isDefinitelyOffline } from '@/src/lib/network';
import { useAuth } from '@/src/providers/AuthProvider';
import { forWeekOf, squadErrorMessage } from './model';

/**
 * GET /squads: last saved copy at once (also offline), refreshed on focus. `run` makes a
 * change, shows the answer, and throws an Error with user-facing text; one at a time.
 */
export function useSquad() {
  const { user } = useAuth();
  const on = useFeatureFlag('squads', true);
  const resource = useCachedResource<SquadState>(user && on ? cacheKeys.squad(user.id) : null, getSquad, cacheTTL.SHORT);
  const { data, setData, refresh } = resource;
  useReturnRefresh(refresh);
  const today = localDateKey(new Date());
  const state = useMemo(() => (data ? forWeekOf(data, today) : null), [data, today]);

  const [busy, setBusy] = useState<string | null>(null);
  const running = useRef(false);
  const run = useCallback(async (key: string, change: () => Promise<SquadState>): Promise<boolean> => {
    if (running.current) return false;
    running.current = true;
    setBusy(key);
    try {
      if (await isDefinitelyOffline()) throw Object.assign(new Error('offline'), { status: undefined });
      setData(await change());
      return true;
    } catch (e) {
      // The squad changed under us (removed, invitation withdrawn): show it as it is now.
      if ((e as { status?: number }).status) refresh();
      throw new Error(squadErrorMessage(e));
    } finally {
      running.current = false;
      setBusy(null);
    }
  }, [setData, refresh]);

  return { ...resource, on, state, today, busy, run };
}
