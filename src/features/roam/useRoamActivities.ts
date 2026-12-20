import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { computeStats } from '@/src/features/roam/geo';
import { useServerBack } from '@/src/hooks/useServerBack';
import { isAuthError } from '@/src/lib/api';
import {
  listActivities,
  type ActivityListResponse,
  type ActivitySummary,
  type CreateActivityInput,
} from '@/src/lib/api/activities';
import { cacheGetStale, cacheKeys, cacheSet, cacheTTL } from '@/src/lib/cache';
import { getOfflineQueue } from '@/src/lib/cache/indexeddb';
import { isDefinitelyOffline } from '@/src/lib/network';
import { onOfflineSync } from '@/src/lib/offline/syncEngine';

/**
 * A Roam saved offline, still in the upload queue — shown in the list so it
 * doesn't look lost. Numbers come from the same rules as the backend (geo.ts);
 * XP is only known once it's uploaded.
 */
export function pendingSummary(input: CreateActivityInput): ActivitySummary {
  const stats = computeStats(input.points, input.activity_type, input.vehicle_windows);
  const elapsed = (new Date(input.ended_at).getTime() - new Date(input.started_at).getTime()) / 1000;
  return {
    id: `pending-${input.client_activity_id}`,
    activity_type: input.activity_type,
    name: input.name ?? null,
    started_at: input.started_at,
    ended_at: input.ended_at,
    local_date: input.local_date,
    elapsed_time_sec: Math.max(0, Math.round(elapsed)),
    moving_time_sec: stats.movingTimeSec,
    distance_m: stats.distanceM,
    avg_speed_mps: stats.avgSpeedMps,
    max_speed_mps: stats.maxSpeedMps,
    avg_pace_sec_per_km: stats.avgPaceSecPerKm,
    vehicle_distance_m: stats.vehicleDistanceM,
    vehicle_detected: stats.vehicleDetected,
    xp_eligible: stats.xpEligible,
    xp: 0,
    steps: stats.steps,
  };
}

const PAGE = 20;

async function loadPending(): Promise<ActivitySummary[]> {
  const queue = await getOfflineQueue().catch(() => []);
  return queue
    .filter((m) => m.type === 'SAVE_ACTIVITY' && m.payload?.points)
    .map((m) => pendingSummary(m.payload as CreateActivityInput))
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
}

/** Adds an older page; a Roam saved meanwhile shifts the pages, so repeats are dropped. */
export function appendPage(list: ActivitySummary[], page: ActivitySummary[]): ActivitySummary[] {
  const seen = new Set(list.map((a) => a.id));
  return [...list, ...page.filter((a) => !seen.has(a.id))];
}

/**
 * Roam history + this week's totals: cached first, refreshed on every focus.
 * Older pages load on demand (`loadMore`) and are kept across refreshes.
 */
export function useRoamActivities(userId: string | undefined) {
  const [data, setData] = useState<ActivityListResponse | null>(null);
  const [pending, setPending] = useState<ActivitySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [failed, setFailed] = useState(false);
  const [older, setOlder] = useState<ActivitySummary[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const moreRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId) {
      setLoading(false); // nothing to load without a signed-in user
      return;
    }
    loadPending().then(setPending);
    const key = cacheKeys.roamActivities(userId);
    const cached = await cacheGetStale<ActivityListResponse>(key);
    if (cached) {
      setData(cached);
      setLoading(false);
    }
    try {
      const fresh = await listActivities();
      setData(fresh);
      setError(null);
      setOffline(false);
      setFailed(false);
      await cacheSet(key, fresh, cacheTTL.LONG);
    } catch (e) {
      if (isAuthError(e)) return;
      setFailed(true);
      // Offline with a cached list on screen: nothing to report.
      const noNetwork = !(e as { status?: number })?.status && (await isDefinitelyOffline());
      setOffline(noNetwork);
      setError(
        cached
          ? null
          : noNetwork
            ? "You're offline. Your past Roams will load when you reconnect."
            : 'Couldn’t reach the server. Your Roams will load as soon as it answers.',
      );
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  // A Roam saved offline just uploaded: swap its pending row for the real one.
  useEffect(() => onOfflineSync(() => refresh()), [refresh]);
  useServerBack(refresh, failed);
  useEffect(() => setOlder([]), [userId]);

  const firstPage = data?.data;
  const all = useMemo(() => (firstPage ? appendPage(firstPage, older) : []), [firstPage, older]);
  const hasMore = !!data && all.length < data.meta.total;
  const loadMore = useCallback(async () => {
    if (moreRef.current) return;
    moreRef.current = true;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const res = await listActivities(Math.floor(all.length / PAGE) + 1, PAGE);
      setOlder((prev) => appendPage(prev, res.data));
    } catch (e) {
      if (!isAuthError(e)) setMoreFailed(true);
    } finally {
      moreRef.current = false;
      setLoadingMore(false);
    }
  }, [all.length]);

  return { data, list: all, pending, loading, error, offline, refresh, hasMore, loadMore, loadingMore, moreFailed };
}
