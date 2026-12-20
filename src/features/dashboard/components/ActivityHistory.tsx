import React, { useMemo } from 'react';

import { useProgressDaily, useProgressSummary } from '@/src/features/progress/data';
import type { WeekStreak } from '@/src/features/progress/weekStreak';
import { addDays } from '@/src/features/progress/range';
import { localDateKey } from '@/src/lib/api/workoutSessions';
import { ActivityHeatmap } from './ActivityHeatmap';

/** Days the heatmap's grid can reach back (5 months and the week they start in). */
const DAYS_BACK = 165;

/**
 * Home's history, opened on demand. It used to be drawn from the dashboard's last
 * 50 workouts, so someone with 270 read "50 workouts tracked, 50 active days".
 */
export function ActivityHistory({ userId, streak, fallback }: { userId: string; streak?: WeekStreak; fallback: ReadonlyMap<string, number> }) {
  const today = localDateKey(new Date());
  const range = useMemo(() => ({ from: addDays(today, -DAYS_BACK), to: today }), [today]);
  const daily = useProgressDaily(userId, range);
  const lifetime = useProgressSummary(userId).data?.lifetime;
  const days = useMemo(() => {
    if (!daily.data) return fallback;
    return new Map(daily.data.days.map((d) => [d.date, d.workouts + d.roams] as const));
  }, [daily.data, fallback]);
  return <ActivityHeatmap streak={streak} activityDays={days} totalWorkouts={lifetime?.workouts} activeDays={[...days.values()].filter((n) => n > 0).length} />;
}
