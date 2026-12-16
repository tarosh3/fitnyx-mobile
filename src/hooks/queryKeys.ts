// React Query keys shared across modules. Kept dependency-free so providers
// (e.g. WorkoutProvider) can invalidate a query without importing the hook
// that defines it — useRetentionMetrics itself imports WorkoutProvider.
export const retentionMetricsKey = (userId?: string) => ['retentionMetrics', userId];

/** Prefix of every Progress query (streak, totals, records): refresh it when training changes. */
export const progressKey = ['progress'] as const;
