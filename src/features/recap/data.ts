import { useCallback, useEffect, useState } from 'react';

import { fetchProgressDaily } from '@/src/lib/api/progress';
import { fetchReportData } from '@/src/lib/api/reports';
import { cacheGetStale, cacheKeys, cacheSet, cacheTTL } from '@/src/lib/cache';
import { useAuth } from '@/src/providers/AuthProvider';
import { buildRecap, recapRange, type Recap } from './model';

/**
 * The year's recap: the saved copy at once (also offline), then worked out
 * afresh from the year's report data. Only the small result is saved.
 */
export function useYearRecap(year: number) {
  const { user } = useAuth();
  const key = user ? cacheKeys.yearRecap(user.id, year) : null;
  const [recap, setRecap] = useState<Recap | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!key) return;
    setLoading(true);
    try {
      const { from, to } = recapRange(year, new Date());
      const [data, daily] = await Promise.all([fetchReportData(from, to), fetchProgressDaily(from, to).catch(() => ({ days: [] }))]);
      const fresh = buildRecap(year, to, data, daily.days);
      setRecap(fresh);
      setFailed(false);
      cacheSet(key, fresh, cacheTTL.DAY).catch(() => undefined);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [key, year]);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    cacheGetStale<Recap>(key).then((saved) => {
      if (alive && saved) setRecap((prev) => prev ?? saved);
    });
    load();
    return () => {
      alive = false;
    };
  }, [key, load]);

  return { recap, loading, failed, reload: load };
}
