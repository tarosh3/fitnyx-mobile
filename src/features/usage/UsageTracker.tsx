import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useFeatureFlag } from '@/src/features/appConfig/store';
import { useAuth } from '@/src/providers/AuthProvider';
import { featureForPath } from './model';
import { countUse, flushUsage, setUsageUser } from './store';

/**
 * Counts screen opens and sends the totals when the app goes to the background
 * or comes back. Only for a signed-in, onboarded user (a call with no session
 * would sign a new user out), and off with the remote flag `usage_counts`.
 */
export function UsageTracker() {
  const { user, onboardingComplete } = useAuth();
  const on = useFeatureFlag('usage_counts', true);
  const pathname = usePathname();
  const id = on && onboardingComplete ? user?.id ?? null : null;

  useEffect(() => {
    let alive = true;
    setUsageUser(id).then(() => { if (alive && id) flushUsage(); });
    return () => { alive = false; };
  }, [id]);

  useEffect(() => {
    const feature = id ? featureForPath(pathname) : null;
    if (feature) countUse(feature);
  }, [pathname, id]);

  useEffect(() => {
    if (!id) return;
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'inactive') flushUsage(); });
    return () => sub.remove();
  }, [id]);

  return null;
}
