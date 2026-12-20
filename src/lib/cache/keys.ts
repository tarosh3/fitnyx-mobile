export const cacheKeys = {
  userProfile: (userId: string) => `user:${userId}`,
  userMetrics: (userId: string) => `metrics:${userId}`,
  onboardingStatus: (userId: string) => `onboarding:${userId}`,
  workoutPlans: (userId: string) => `plans:${userId}`,
  exercises: 'exercises:all',
  // The whole exercise catalog (summary fields only) for instant local search
  // and full offline browse — synced daily, searched on the device.
  exerciseCatalog: 'exercises:catalog',
  // First page of the exercise list per filter combination (offline fallback).
  exerciseListPage: (filters: string) => `exercises:list:${filters}`,
  exerciseCategories: 'exercises:categories',
  exerciseHistory: (uuid: string) => `exercise-history:${uuid}`,
  dashboard: (userId: string) => `dashboard:${userId}`,
  // Per local day, so yesterday's insight is never served after midnight.
  dailyInsight: (userId: string, date: string) => `daily-insight:${userId}:${date}`,
  bodyMetricsLatest: (userId: string) => `bodyMetrics:latest:${userId}`,
  bodyMetricsHistory: (userId: string) => `bodyMetrics:history:${userId}`,
  fitnessProfile: (userId: string) => `fitnessProfile:${userId}`,
  roamActivities: (userId: string) => `roam:activities:${userId}`,
  roamHeatmap: (userId: string) => `roam:heatmap:${userId}`,
  // Workouts tab
  routines: (userId: string) => `workouts:routines:${userId}`,
  workoutHistory: (userId: string) => `workouts:history:${userId}`,
  workoutSession: (sessionId: string) => `workouts:session:${sessionId}`,
  programs: 'workouts:programs',
  // What to train today, per local day; the targets of the one started from it.
  todayWorkout: (userId: string, date: string) => `workouts:today:${userId}:${date}`,
  todayRun: 'workouts:today-run',
  sessionSupersets: 'workouts:session-supersets',
  sessionRows: 'workouts:session-rows',
  workoutLiveActivity: 'workouts:live-activity',
  /** Set once the rest alert has asked for notification permission. */
  restAlertAsked: 'workouts:rest-alert-asked',
  exactAlarmHintClosed: 'workouts:exact-alarm-hint-closed',
  workoutNotificationOpen: 'workouts:notification-open',
  roamActivity: (userId: string, id: string) => `roam:activity:${userId}:${id}`,
  // Diet — per local day / range, user-scoped so accounts on one device never mix.
  dietLogs: (userId: string, date: string) => `diet:logs:${userId}:${date}`,
  dietSummary: (userId: string, from: string, to: string) => `diet:summary:${userId}:${from}:${to}`,
  dietRecentFoods: (userId: string) => `diet:recent-foods:${userId}`,
  // Reports: the last AI report status, so a written report opens offline.
  aiReport: (userId: string) => `reports:ai:${userId}`,
  // Progress tab — per date range; the summary (streak, totals, records) is one per user.
  progressDaily: (userId: string, from: string, to: string) => `progress:daily:${userId}:${from}:${to}`,
  progressStrength: (userId: string, from: string, to: string) => `progress:strength:${userId}:${from}:${to}`,
  progressSummary: (userId: string) => `progress:summary:${userId}`,
  // The year recap, worked out on the phone from the year's report data (v1 = recap/model.ts shape).
  yearRecap: (userId: string, year: number) => `recap:v2:${userId}:${year}`,
  // Plan from the onboarding answers (GET /plan) and the Home "plan ready" card's dismissal.
  plan: (userId: string) => `plan:${userId}`,
  planIntroDismissed: (userId: string) => `plan:intro-dismissed:${userId}`,
  // Free / Pro (GET /me/entitlement): no expiry, so an offline Pro user stays Pro.
  // What backup.ts last sent or read (water, reminders, units); cleared by sign-out, so the next sign-in restores.
  backupState: (userId: string) => `backup:state:${userId}`,
  entitlement: (userId: string) => `entitlement:${userId}`,
  // Referrals + Sparks (GET /referrals).
  referrals: (userId: string) => `referrals:${userId}`,
  // Adaptive program (GET /programs/active) and a day's targets, for offline workouts.
  activeProgram: (userId: string) => `program:active:${userId}`,
  programTargets: (userId: string, dayId: string) => `program:targets:${userId}:${dayId}`,
  // Check-in reviews the user has opened (calendar weeks), per program.
  programCheckinSeen: (userId: string, programId: string) => `program:checkin-seen:${userId}:${programId}`,
  healthHintDismissed: (userId: string) => `health:hint-dismissed:${userId}`,
  // Daily activity + diet goals (GET /goals); a reached goal's notification, once per day.
  goals: (userId: string) => `goals:${userId}`,
  goalNotified: (userId: string, date: string) => `goals:notified:${userId}:${date}`,
  // Friends list + incoming request count (GET /friends) and pending requests, shown offline.
  friends: (userId: string) => `friends:${userId}`,
  friendRequests: (userId: string, direction: 'incoming' | 'outgoing') => `friends:requests:${direction}:${userId}`,
  // Arena leaderboards, per board / scope / period / local date (shown offline as last seen).
  arenaBoard: (userId: string, board: string, scope: string, period: string, date: string) => `arena:${userId}:${board}:${scope}:${period}:${date}`,
  // In-app notifications (GET /notifications) — the list and the bell's unread badge.
  notifications: (userId: string) => `notifications:${userId}`,
  // Feature opens not reported yet (POST /usage).
  usageCounts: (userId: string) => `usage:counts:${userId}`,
  // My squad + invitations waiting (GET /squads), shown offline.
  squad: (userId: string) => `squad:${userId}`,
  // Posts: the friends feed's first page, one post, its comments; which post a
  // Roam / workout became (set when posted from this phone); the newest feed
  // post seen (the "caught up" line); muted user ids (GET /friends/mutes).
  feed: (userId: string) => `feed:${userId}`,
  userPosts: (userId: string, authorId: string) => `posts:user:${authorId}:${userId}`,
  post: (userId: string, postId: string) => `post:${postId}:${userId}`,
  postComments: (userId: string, postId: string) => `post:comments:${postId}:${userId}`,
  postForSource: (userId: string, sourceId: string) => `post:source:${sourceId}:${userId}`,
  feedSeen: (userId: string) => `feed:seen:${userId}`,
  mutes: (userId: string) => `friends:mutes:${userId}`,
  // Share-card designs published by the backend (GET /share-cards/catalog), per backend.
  shareCardCatalog: (apiBase: string) => `share-card-catalog:v1:${apiBase}`,
  // Remote app config (GET /app-config, public), per backend; Home notices the user closed.
  appConfig: (apiBase: string) => `app-config:v1:${apiBase}`,
  appNoticeDismissed: (notice: string) => `app-notice:dismissed:${notice}`,

  exerciseUsage: (userId: string) => `exercise:usage:${userId}`,
  // Guided cardio: the run in progress, comfortable settings per machine, past runs.
  cardioRun: (userId: string) => `cardio:run:${userId}`,
  cardioComfort: (userId: string) => `cardio:comfort:${userId}`,
  cardioHistory: (userId: string) => `cardio:history:${userId}`,
  // v2: series read before 2026-12-06 ignored the date range (all-time HRV/sleep).
  readinessSeries: (userId: string) => `readiness:series:v2:${userId}`,
} as const;

export const cacheTTL = {
  SHORT: 1 * 60 * 1000,
  MEDIUM: 5 * 60 * 1000,
  LONG: 30 * 60 * 1000,
  VERY_LONG: 60 * 60 * 1000,
  DAY: 24 * 60 * 60 * 1000,
} as const;

export const staleTime = {
  INSTANT: 0,
  SHORT: 10 * 1000,
  MEDIUM: 30 * 1000,
  LONG: 60 * 1000,
} as const;
