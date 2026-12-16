/**
 * Features whose opens are counted. Mirrors backend internal/usage (Features):
 * change both together, or the server drops the new name. Counts only, never
 * what someone typed, logged or looked at.
 */
export const USAGE_FEATURES = [
  'home', 'feed', 'post', 'workouts', 'logger', 'history', 'exercise', 'routine', 'routine_edit', 'superset', 'today_workout',
  'program', 'cardio', 'report', 'roam', 'roam_record', 'roam_detail', 'roam_race', 'progress', 'trophies', 'readiness',
  'body_stats', 'arena', 'friends', 'squads', 'notifications', 'diet', 'diet_log', 'diet_photo', 'diet_insights', 'filo',
  'share_card', 'plan', 'goals', 'profile', 'settings', 'pro', 'referrals', 'recap',
] as const;
export type UsageFeature = (typeof USAGE_FEATURES)[number];
export type UsageCounts = Partial<Record<UsageFeature, number>>;

/** Same cap as the server: more than this in one report is a bug. */
export const MAX_PER_REPORT = 500;

// First match wins, so the longer path goes above its parent.
const ROUTES: [RegExp, UsageFeature][] = [
  [/^\/$/, 'home'],
  [/^\/feed$/, 'feed'],
  [/^\/post\//, 'post'],
  [/^\/workouts\/session\//, 'logger'],
  [/^\/workouts\/history/, 'history'],
  [/^\/workouts\/exercise\//, 'exercise'],
  [/^\/workouts\/routine\/edit$/, 'routine_edit'],
  [/^\/workouts\/routine\//, 'routine'],
  [/^\/workouts\/today$/, 'today_workout'],
  [/^\/workouts\/programs/, 'program'],
  [/^\/workouts\/report$/, 'report'],
  [/^\/workouts$/, 'workouts'],
  [/^\/program$/, 'program'],
  [/^\/cardio/, 'cardio'],
  [/^\/roam\/record$/, 'roam_record'],
  [/^\/roam\/heatmap$/, 'roam'],
  [/^\/roam\/./, 'roam_detail'],
  [/^\/roam$/, 'roam'],
  [/^\/dashboard\/stats$/, 'body_stats'],
  [/^\/dashboard$/, 'progress'],
  [/^\/trophies$/, 'trophies'],
  [/^\/readiness$/, 'readiness'],
  [/^\/arena$/, 'arena'],
  [/^\/friends$/, 'friends'],
  [/^\/squads$/, 'squads'],
  [/^\/notifications$/, 'notifications'],
  [/^\/diet\/log$/, 'diet_log'],
  [/^\/diet\/photo$/, 'diet_photo'],
  [/^\/diet\/insights$/, 'diet_insights'],
  [/^\/diet/, 'diet'],
  [/^\/plan$/, 'plan'],
  [/^\/me$/, 'profile'],
  [/^\/settings/, 'settings'],
  [/^\/pro$/, 'pro'],
  [/^\/referrals$/, 'referrals'],
  [/^\/recap$/, 'recap'],
];

/** The feature a screen belongs to; null = not counted (sign-in, legal pages…). */
export function featureForPath(pathname: string): UsageFeature | null {
  return ROUTES.find(([re]) => re.test(pathname))?.[1] ?? null;
}

export function addCounts(a: UsageCounts, b: UsageCounts): UsageCounts {
  const out: UsageCounts = { ...a };
  (Object.keys(b) as UsageFeature[]).forEach((k) => { out[k] = Math.min(MAX_PER_REPORT, (out[k] ?? 0) + (b[k] ?? 0)); });
  return out;
}

export const isEmpty = (c: UsageCounts) => Object.keys(c).length === 0;
