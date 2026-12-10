import { POST_MUTATIONS, sendQueuedPostChange } from '@/src/features/feed/sync';
import { saveMetric } from '@/src/lib/api';
import { createActivity } from '@/src/lib/api/activities';
import { syncRoamToHealth } from '@/src/lib/health';
import { createDietLog, deleteDietLog } from '@/src/lib/api/diet';
import { createCustomExercise } from '@/src/lib/api/exercises';
import { cacheExercise } from '@/src/lib/offline/exerciseCache';
import {
  logExerciseSet,
  updateExerciseLog,
  deleteExerciseLog,
  sessionAction,
} from '@/src/lib/api/workoutSessions';
import {
  addToOfflineQueue,
  getOfflineQueue,
  removeFromOfflineQueue,
  updateOfflineQueue,
  OfflineMutation,
} from '@/src/lib/cache/indexeddb';
import {
  clearPersistedSession,
  cleanupStaleSessions,
  deleteOfflineLog,
  isOfflineId,
  promoteOfflineLog,
  promoteOfflineSession,
  pruneIdMappings,
  resolveId,
  setIdMapping,
} from './offlineStore';

export interface SyncResult {
  processed: number;
  failed: number;
  errors: Array<{ mutation: OfflineMutation; error: string }>;
  /**
   * Synced changes other than the live logger's sets (`payload.live`). Those
   * already show on the logger, so syncing them alone doesn't refetch screens:
   * each set would otherwise refetch every open query mid-workout.
   */
  refresh?: number;
}

const resolveSessionId = resolveId;

/**
 * Takes a synced mutation off the queue and returns the entry as it is now —
 * null if the user removed it meanwhile. Atomic, so an edit or delete made
 * while the request was in flight is never lost between the check and removal.
 */
async function takeFromQueue(id: string): Promise<OfflineMutation | null> {
  let current: OfflineMutation | null = null;
  await updateOfflineQueue((queue) => {
    current = queue.find((m) => m.id === id) ?? null;
    return queue.filter((m) => m.id !== id);
  });
  return current;
}

/**
 * @param stalledSessions server sessions with a change still to retry this run.
 */
async function processMutation(mutation: OfflineMutation, stalledSessions: Set<string> = new Set()): Promise<void> {
  const { type, payload } = mutation;

  switch (type) {
    case 'UPDATE_STATS': {
      await saveMetric(payload);
      break;
    }

    case 'START_SESSION': {
      try {
        // Use the validated /action endpoint (checks plan ownership + deletion)
        const session = await sessionAction('start', {
          planId: payload.planId,
          dayId: payload.dayId,
          startedAt: payload.startedAt,
        });
        await promoteOfflineSession(payload.tempId, session.id);
      } catch (error: any) {
        // 409 = server already has an active session. If that is an earlier
        // workout whose own change (a set, its finish) still has to retry, wait
        // for it: mapping now would pour this workout into that one. Otherwise
        // it's this workout (a start that timed out but reached the server) or
        // a forgotten open one, which the app joins online too.
        const openId: string | undefined = error?.data?.session?.id;
        if (error?.status === 409 && openId && stalledSessions.has(openId)) {
          throw new Error('Waiting for the open workout to sync — not yet synced');
        }
        if (error?.status === 409 && openId) {
          await promoteOfflineSession(payload.tempId, openId);
        } else {
          throw error;
        }
      }
      break;
    }

    case 'LOG_SET': {
      const realSessionId = await resolveSessionId(payload.sessionId);
      if (realSessionId.startsWith('offline-')) {
        throw new Error('Session not yet synced — will retry');
      }
      const log = await logExerciseSet(realSessionId, {
        exercise_uuid: payload.exerciseUuid,
        set_number: payload.setNumber,
        actual_reps: payload.reps,
        actual_weight_kg: payload.weightKg,
        actual_assist_kg: payload.assistKg,
        actual_duration_sec: payload.durationSec,
        actual_distance_m: payload.distanceM,
        rpe: payload.rpe,
      });
      if (payload.logId && log?.id) await promoteOfflineLog(realSessionId, payload.logId, log.id);

      // The set may have been edited or deleted while this request was in
      // flight (offlineApi rewrites / removes the queued LOG_SET). Apply that
      // to the set the server just created.
      const now = await takeFromQueue(mutation.id);
      if (!log?.id) break;
      if (!now) {
        await deleteOfflineLog(realSessionId, log.id);
        await deleteExerciseLog(log.id).catch(() =>
          addToOfflineQueue({ type: 'DELETE_SET', payload: { sessionId: realSessionId, logId: log.id } }),
        );
      } else if (
        now.payload.reps !== payload.reps ||
        now.payload.weightKg !== payload.weightKg ||
        now.payload.assistKg !== payload.assistKg ||
        now.payload.durationSec !== payload.durationSec ||
        now.payload.distanceM !== payload.distanceM ||
        now.payload.rpe !== payload.rpe
      ) {
        // weight 0 = bodyweight (clears a weight that was set)
        const edit = {
          reps: now.payload.reps, weightKg: now.payload.weightKg ?? 0, assistKg: now.payload.assistKg,
          durationSec: now.payload.durationSec, distanceM: now.payload.distanceM, rpe: now.payload.rpe,
        };
        await updateExerciseLog(log.id, {
          actual_reps: edit.reps,
          actual_weight_kg: edit.weightKg,
          actual_assist_kg: edit.assistKg,
          actual_duration_sec: edit.durationSec,
          actual_distance_m: edit.distanceM,
          rpe: edit.rpe,
        }).catch(() =>
          addToOfflineQueue({ type: 'UPDATE_SET', payload: { sessionId: realSessionId, logId: log.id, ...edit } }),
        );
      }
      break;
    }

    case 'UPDATE_SET': {
      // A set created offline whose LOG_SET hasn't synced was edited in the
      // queue instead (offlineApi); one that has synced resolves to its server id.
      const logId = await resolveId(payload.logId);
      if (isOfflineId(logId)) break;
      await updateExerciseLog(logId, {
        actual_reps: payload.reps,
        actual_weight_kg: payload.weightKg,
        actual_assist_kg: payload.assistKg,
        actual_duration_sec: payload.durationSec,
        actual_distance_m: payload.distanceM,
        rpe: payload.rpe,
      });
      break;
    }

    case 'DELETE_SET': {
      const logId = await resolveId(payload.logId);
      if (isOfflineId(logId)) break;
      await deleteExerciseLog(logId);
      break;
    }

    case 'PAUSE_SESSION': {
      const realId = await resolveSessionId(payload.sessionId);
      if (realId.startsWith('offline-')) throw new Error('Session not yet synced');
      await sessionAction('pause', { sessionId: realId, timestamp: payload.timestamp });
      break;
    }

    case 'RESUME_SESSION': {
      const realId = await resolveSessionId(payload.sessionId);
      if (realId.startsWith('offline-')) throw new Error('Session not yet synced');
      await sessionAction('resume', { sessionId: realId, timestamp: payload.timestamp });
      break;
    }

    case 'FINISH_SESSION': {
      const realId = await resolveSessionId(payload.sessionId);
      if (realId.startsWith('offline-')) throw new Error('Session not yet synced');
      await sessionAction('finish', { sessionId: realId, timestamp: payload.timestamp });
      // Clean up offline data for this session
      await clearPersistedSession(realId);
      break;
    }

    case 'ABANDON_SESSION': {
      const realId = await resolveSessionId(payload.sessionId);
      if (realId.startsWith('offline-')) throw new Error('Session not yet synced');
      await sessionAction('abandon', { sessionId: realId, timestamp: payload.timestamp });
      await clearPersistedSession(realId);
      break;
    }

    case 'SAVE_ACTIVITY': {
      // A Roam saved while offline. Idempotent server-side (client_activity_id).
      // Its list id was `pending-<client id>`: a post queued for it resolves through this.
      const saved = await createActivity(payload);
      if (saved?.id && payload?.client_activity_id) await setIdMapping(`pending-${payload.client_activity_id}`, saved.id);
      // A Roam saved online is mirrored to Apple Health / Health Connect in
      // upload.ts; one saved offline only reaches the server here.
      if (saved?.id) syncRoamToHealth(saved).catch(() => undefined);
      break;
    }

    case 'LOG_MEAL': {
      // A diet log saved while offline. Idempotent server-side (client_log_id).
      await createDietLog(payload);
      break;
    }

    case 'CREATE_EXERCISE': {
      // A custom exercise made offline. Idempotent server-side (device-made uuid).
      const created = await createCustomExercise(payload);
      await cacheExercise(created.uuid, created);
      break;
    }

    case 'DELETE_MEAL_LOG': {
      try {
        await deleteDietLog(payload.clientLogId);
      } catch (error) {
        // Already gone (deleted on another device): nothing left to do.
        if ((error as { status?: number }).status !== 404) throw error;
      }
      break;
    }

    default:
      if (POST_MUTATIONS.has(type)) {
        await sendQueuedPostChange(mutation);
        break;
      }
      console.warn(`Unknown offline mutation type: ${type}`);
  }
}

export function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

let currentRun: Promise<SyncResult> | null = null;
let rerunRequested = false;
const syncListeners = new Set<(result: SyncResult) => void>();

/** Called after a sync run that sent something, so screens can refetch. */
export function onOfflineSync(listener: (result: SyncResult) => void): () => void {
  syncListeners.add(listener);
  return () => syncListeners.delete(listener);
}

export function processOfflineQueue(): Promise<SyncResult> {
  // Prevent concurrent sync runs (AuthProvider + SyncManager can both trigger).
  // A trigger that lands mid-run (a set logged while syncing) gets one more
  // pass afterwards instead of waiting for the next reconnect, and waits for
  // it: Finish relies on that to send the workout's sets first.
  if (currentRun) {
    rerunRequested = true;
    return currentRun;
  }
  currentRun = runQueue().finally(() => {
    currentRun = null;
  });
  return currentRun;
}

async function runQueue(): Promise<SyncResult> {
  const total: SyncResult = { processed: 0, failed: 0, errors: [], refresh: 0 };
  do {
    rerunRequested = false;
    const result = await processOfflineQueueInternal();
    total.processed += result.processed;
    total.refresh = (total.refresh ?? 0) + (result.refresh ?? 0);
    total.failed = result.failed;
    total.errors = result.errors;
  } while (rerunRequested);
  if (total.refresh) syncListeners.forEach((listener) => listener(total));
  return total;
}

async function processOfflineQueueInternal(): Promise<SyncResult> {
  const queue = await getOfflineQueue();
  if (!queue.length) return { processed: 0, failed: 0, errors: [] };

  // Sort by timestamp to process in order
  const sorted = [...queue].sort((a, b) => a.timestamp - b.timestamp);

  const result: SyncResult = { processed: 0, failed: 0, errors: [], refresh: 0 };
  // A session with a change still to retry: its later pause/resume/finish/
  // abandon waits too, so a finish never reaches the server before its sets
  // (Grit and the summary are scored from what the server has).
  const stalledSessions = new Set<string>();
  // Offline sessions whose START the server permanently rejected — their sets
  // and actions can never sync, so they're dropped instead of retried forever.
  const rejectedSessions = new Set<string>();
  // Custom exercises whose CREATE didn't reach the server this run. Their sets
  // wait (a set for an unknown exercise is a hard 400 and would be dropped).
  const waitingExercises = new Set<string>();
  const rejectedExercises = new Set<string>();

  for (const mutation of sorted) {
    const sessionKey = typeof mutation.payload?.sessionId === 'string' ? await resolveId(mutation.payload.sessionId) : null;
    if (mutation.payload?.sessionId && rejectedSessions.has(mutation.payload.sessionId)) {
      await removeFromOfflineQueue(mutation.id);
      result.failed++;
      result.errors.push({ mutation, error: 'Session start was rejected by the server' });
      continue;
    }
    const exerciseUuid = mutation.type === 'LOG_SET' ? mutation.payload?.exerciseUuid : undefined;
    if (exerciseUuid && rejectedExercises.has(exerciseUuid)) {
      await removeFromOfflineQueue(mutation.id);
      result.failed++;
      result.errors.push({ mutation, error: 'Custom exercise was rejected by the server' });
      continue;
    }
    if (exerciseUuid && waitingExercises.has(exerciseUuid)) {
      if (sessionKey) stalledSessions.add(sessionKey);
      result.failed++;
      result.errors.push({ mutation, error: 'Exercise not yet synced — will retry' });
      continue;
    }
    const isSessionAction = mutation.type !== 'START_SESSION' && mutation.type.endsWith('_SESSION');
    if (isSessionAction && sessionKey && stalledSessions.has(sessionKey)) {
      result.failed++;
      result.errors.push({ mutation, error: 'Waiting on an earlier change — will retry' });
      continue;
    }
    try {
      await processMutation(mutation, stalledSessions);
      await removeFromOfflineQueue(mutation.id);
      result.processed++;
      if (!mutation.payload?.live) result.refresh = (result.refresh ?? 0) + 1;
    } catch (error: any) {
      const message = error?.message || 'Unknown error';
      const status = error?.status;

      // Keep in queue for retry if:
      // - Session not yet synced (dependency ordering)
      // - No HTTP status (network/transient error)
      // - Timeout, rate limit or server error — the mutation itself is fine.
      //   Replaying a whole offline workout can exceed the 60 req/min limit;
      //   dropping on 429 would silently lose sets.
      if (message.includes('not yet synced') || !status || isTransientStatus(status)) {
        if (mutation.type === 'CREATE_EXERCISE') waitingExercises.add(mutation.payload?.uuid);
        if (sessionKey) stalledSessions.add(sessionKey);
        result.failed++;
        result.errors.push({ mutation, error: message });
        continue;
      }

      // Hard client rejection (other 4xx) — remove from queue, mutation is invalid
      console.warn(`Sync failed for ${mutation.type} (${status}):`, message);
      await removeFromOfflineQueue(mutation.id);
      if (mutation.type === 'START_SESSION' && mutation.payload?.tempId) {
        rejectedSessions.add(mutation.payload.tempId);
        await clearPersistedSession(mutation.payload.tempId);
      }
      if (mutation.type === 'CREATE_EXERCISE') rejectedExercises.add(mutation.payload?.uuid);
      result.failed++;
      result.errors.push({ mutation, error: message });
    }
  }

  // Forget offline→server id mappings nothing can reach any more. Kept while a
  // queued mutation or a stored session/set still uses them: a session screen
  // opened offline keeps its offline id after the session syncs.
  const remaining = await getOfflineQueue();
  const referenced = new Set<string>();
  for (const m of remaining) {
    for (const v of [m.payload?.sessionId, m.payload?.logId, m.payload?.tempId, m.payload?.source_id]) {
      if (typeof v === 'string') referenced.add(v);
    }
  }
  await pruneIdMappings(referenced).catch(() => {});

  // Clean up stale completed/abandoned sessions older than 7 days
  await cleanupStaleSessions().catch(() => {});

  return result;
}
