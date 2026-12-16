import type { ProgressSummary } from '@/src/lib/api/progress';
import { useProgressSummary } from './data';

export type WeekStreak = ProgressSummary['streak'];

/**
 * The one streak in the app: weeks in a row with at least one workout or Roam.
 * Rest days never break it. Undefined until it is known, so nothing shows a false 0.
 */
export function useWeekStreak(userId: string | undefined): WeekStreak | undefined {
  return useProgressSummary(userId).data?.streak;
}

/** What to do to keep (or start) it. */
export function streakLine(s: WeekStreak): string {
  if (s.current_weeks === 0) return s.best_weeks > 0 ? `Train this week to start a new one · Best ${s.best_weeks}` : 'Train once this week to start one';
  const best = s.best_weeks > s.current_weeks ? ` · Best ${s.best_weeks}` : ' · Your best yet';
  return (s.this_week ? 'This week counts already' : `Train by Sunday to make it ${s.current_weeks + 1}`) + best;
}

/** The streak right after a workout was finished: this week counts, even before the server says so. */
export function weeksAfterTraining(s: WeekStreak | undefined): number | undefined {
  if (!s) return undefined;
  return s.this_week ? s.current_weeks : s.current_weeks + 1;
}
