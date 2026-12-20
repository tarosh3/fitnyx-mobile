import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { type DraftSet, draftToLog, draftToUpdate, trackingOf } from '@/src/features/workouts/model';
import { type Block, beatsBest, beatsBestAssist, defaultSetsFor, extraRowsAfterLog, nextSetNumber, pendingRows, setDone } from '@/src/features/workouts/logger/rows';
import { loadProgramTargets, programDayLabel } from '@/src/features/program/data';
import { applyTargets } from '@/src/features/program/model';
import { plannedForSwap } from '@/src/features/workouts/today/model';
import { loadTodayRun, saveTodayRun, type TodayRun } from '@/src/features/workouts/today/store';
import { loadRows, restoreRows, saveRows, toSaved } from '@/src/features/workouts/logger/rowStore';
import { loadSupersets, saveSupersets } from '@/src/features/workouts/logger/supersetStore';
import { type Groups, groupsAfterMove, linkNext, tidyGroups, unlinkTarget } from '@/src/features/workouts/supersets';
import { moveItem } from '@/src/features/workouts/ui/dragOrder';
import { useOfflineAware } from '@/src/hooks/useOfflineAware';
import { fetchExerciseHistory, type ExerciseHistory } from '@/src/lib/api/exercises';
import { getDayExercises, type WorkoutDayExercise } from '@/src/lib/api/workoutPlans';
import type { ExerciseLog, WorkoutSession } from '@/src/lib/api/workoutSessions';
import { idbGet, idbGetStale, idbSet } from '@/src/lib/cache/indexeddb';
import { cacheKeys, cacheTTL } from '@/src/lib/cache/keys';
import { cacheDayExercises, getCachedDayExercises } from '@/src/lib/db';
import { cacheExercisesForDay, fetchExerciseWithCache } from '@/src/lib/offline/exerciseCache';
import { markOfflineLogPr, offlineDeleteLog, offlineGetSession, offlineLogSet, offlineUpdateLog } from '@/src/lib/offline/offlineApi';
import { getIdMapping, isOfflineId } from '@/src/lib/offline/offlineStore';
import { cacheWorkoutVideos } from '@/src/lib/offline/videoCache';
import { useAuth } from '@/src/providers/AuthProvider';
import { useWorkout } from '@/src/providers/WorkoutProvider';
import type { Exercise } from '@/src/types/exercise';

// Sets are saved on the phone first and synced in the background: a weak signal
// must never hold up a ✓.
const LOCAL_FIRST = { localFirst: true };

const groupsOf = (blocks: Block[]): Groups => blocks.map((b) => b.superset ?? null);
const withGroups = (blocks: Block[], groups: Groups): Block[] => blocks.map((b, i) => ((b.superset ?? null) === groups[i] ? b : { ...b, superset: groups[i] }));

export interface LoggedResult {
  log: ExerciseLog;
  pr: boolean;
  restSec: number | null;
}

/** Top set of the most recent day and the all-time best, from the history endpoint (cached). */
async function lastAndBest(uuid: string): Promise<{ last: Partial<DraftSet> | null; bestKg: number | null; bestAssistKg: number | null }> {
  const key = cacheKeys.exerciseHistory(uuid);
  let hist = await idbGet<ExerciseHistory>(key);
  if (!hist) {
    try {
      hist = await fetchExerciseHistory(uuid);
      idbSet(key, hist, cacheTTL.MEDIUM).catch(() => undefined);
    } catch (e) {
      // Offline: last time as this phone knows it beats an empty LAST column.
      hist = await idbGetStale<ExerciseHistory>(key);
      if (!hist) throw e;
    }
  }
  const day = hist?.days?.[hist.days.length - 1];
  let last: Partial<DraftSet> | null = null;
  if (day?.sets?.length) {
    // The top set: heaviest, or least help on an assisted exercise (assist_kg is only set there).
    const top = [...day.sets].sort((a, b) => (a.assist_kg ?? 0) - (b.assist_kg ?? 0) || (b.weight_kg ?? 0) - (a.weight_kg ?? 0) || (b.duration_sec ?? 0) - (a.duration_sec ?? 0) || b.reps - a.reps)[0];
    last = { reps: top.reps, weightKg: top.weight_kg ?? 0, assistKg: top.assist_kg ?? undefined, durationSec: top.duration_sec ?? 0, distanceM: top.distance_m ?? 0 };
  }
  return { last, bestKg: hist?.summary?.best_weight_kg ?? null, bestAssistKg: hist?.summary?.best_assist_kg ?? null };
}

function newBlock(uuid: string, planned: WorkoutDayExercise | null, exercise: Exercise | null, logs: ExerciseLog[], order: number): Block {
  return {
    key: `${uuid}-${order}`, uuid, planned, exercise, logs: [...logs].sort((a, b) => a.set_index - b.set_index),
    extraRows: planned ? 0 : logs.length ? 0 : defaultSetsFor(exercise), drafts: {}, last: null, bestKg: null,
  };
}

/**
 * State and actions for one live workout. Sets go through the offline layer
 * (queued when there's no signal), so every action works offline.
 */
export function useWorkoutLogger(sessionId: string) {
  const router = useRouter();
  const { activeSession, setActiveSession } = useWorkout();
  const { user } = useAuth();
  const userId = user?.id;
  const { isOffline } = useOfflineAware();
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** A planned workout whose exercises couldn't load and aren't saved on this phone. */
  const [plannedMissing, setPlannedMissing] = useState(false);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  /** Started from Today's workout: its targets live on this phone. */
  const todayRun = useRef<TodayRun | null>(null);
  /** Planned exercises of this workout, and those the user took out of it. */
  const plannedUuids = useRef<string[]>([]);
  const removed = useRef<string[]>([]);
  const [planTitle, setPlanTitle] = useState<string | null>(null);

  const enrich = useCallback((uuid: string) => {
    lastAndBest(uuid)
      .then(({ last, bestKg, bestAssistKg }) => setBlocks((prev) => prev.map((b) => (b.uuid === uuid ? { ...b, last, bestKg, bestAssistKg } : b))))
      .catch(() => undefined);
  }, []);

  const load = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await offlineGetSession(sessionId);
      setSession(res.session);
      if (['in_progress', 'paused'].includes(res.session.status)) setActiveSession(res.session);
      const byExercise = new Map<string, ExerciseLog[]>();
      (res.exercise_logs ?? []).forEach((l) => byExercise.set(l.exercise_uuid, [...(byExercise.get(l.exercise_uuid) ?? []), l]));

      let planned: WorkoutDayExercise[] = [];
      let missing = false;
      if (res.session.day_id) {
        try {
          planned = (await getDayExercises(res.session.day_id)).data ?? [];
          cacheDayExercises(res.session.day_id, planned).catch(() => undefined);
        } catch (e: any) {
          const cached = await getCachedDayExercises(res.session.day_id);
          planned = cached ?? [];
          // No status = the network failed; an HTTP error is the server's real answer.
          missing = !cached && !e?.status;
        }
        // A day of the adaptive program: today's targets (earned steps, the week's shape).
        if (userId && planned.length) {
          const targets = await loadProgramTargets(userId, res.session.day_id).catch(() => null);
          planned = applyTargets(planned, targets);
          if (targets) setPlanTitle(await programDayLabel(userId, res.session.day_id).catch(() => null));
        }
      } else {
        todayRun.current = await loadTodayRun(sessionId).catch(() => null);
        planned = todayRun.current?.items ?? [];
        setPlanTitle(todayRun.current?.title ?? null);
      }
      setPlannedMissing(missing);
      const kept = await loadRows(sessionId).catch(() => null);
      removed.current = kept?.removed ?? [];
      // Taken out of this workout, and nothing logged for it since.
      planned = planned.filter((p) => !removed.current.includes(p.exercise_uuid) || byExercise.has(p.exercise_uuid));
      plannedUuids.current = [...planned.map((p) => p.exercise_uuid), ...removed.current];
      const plannedIds = new Set(planned.map((p) => p.exercise_uuid));
      const added = (kept?.rows ?? []).filter((r) => !r.planned).map((r) => r.uuid);
      const adHoc = Array.from(new Set([...added, ...byExercise.keys()])).filter((u) => !plannedIds.has(u));
      const fresh = await Promise.all([
        ...planned.map(async (p, i) => newBlock(p.exercise_uuid, p, p.exercise ?? (await fetchExerciseWithCache(p.exercise_uuid).catch(() => null)), byExercise.get(p.exercise_uuid) ?? [], i)),
        ...adHoc.map(async (u, i) => newBlock(u, null, await fetchExerciseWithCache(u).catch(() => null), byExercise.get(u) ?? [], planned.length + i)),
      ]);
      const next = restoreRows(fresh, kept?.rows);
      // Changed during this workout (kept on the phone), else as the routine has them.
      const mine = await loadSupersets(sessionId).catch(() => null);
      setBlocks(withGroups(next, tidyGroups(next.map((b) => (mine ? mine[b.uuid] : b.planned?.superset_group) ?? null))));
      next.forEach((b) => enrich(b.uuid));
      if (!isOffline && planned.length) {
        cacheExercisesForDay(planned.map((p) => p.exercise_uuid)).catch(() => undefined);
        const videos = next.map((b) => b.exercise?.video_url).filter((u): u is string => !!u && u.endsWith('.mp4'));
        if (videos.length) cacheWorkoutVideos(videos).catch(() => undefined);
      }
    } catch (e: any) {
      setError(e?.message || 'Couldn’t load this workout.');
    } finally {
      setLoading(false);
    }
  }, [sessionId, isOffline, enrich, setActiveSession, userId]);

  useEffect(() => { load(); }, [sessionId]);

  // Pause / resume / finish can also come from the notification (WorkoutProvider):
  // keep this screen's copy of the session in step.
  useEffect(() => {
    if (activeSession && activeSession.id === sessionId) setSession(activeSession);
  }, [activeSession, sessionId]);

  // Started offline and since synced: follow the server id.
  useEffect(() => {
    const liveId = activeSession?.id;
    if (!sessionId || !isOfflineId(sessionId) || !liveId || isOfflineId(liveId)) return;
    getIdMapping(sessionId).then((real) => { if (real === liveId) router.setParams({ id: real }); }).catch(() => undefined);
  }, [activeSession?.id, sessionId]);

  // A swap, removal or move has to survive reopening the workout.
  const plannedOrder = blocks.map((b) => b.planned?.exercise_uuid ?? '').join();
  useEffect(() => {
    if (loading || !todayRun.current) return;
    todayRun.current = { ...todayRun.current, items: blocksRef.current.flatMap((b) => (b.planned ? [b.planned] : [])) };
    saveTodayRun(todayRun.current).catch(() => undefined);
  }, [plannedOrder, loading]);

  const rowsKey = JSON.stringify(toSaved(blocks));
  useEffect(() => {
    if (loading || error) return;
    const here = new Set(blocksRef.current.map((b) => b.uuid));
    removed.current = plannedUuids.current.filter((u) => !here.has(u));
    saveRows(sessionId, toSaved(blocksRef.current), removed.current).catch(() => undefined);
  }, [rowsKey, loading, error]);

  const supersets = blocks.map((b) => `${b.uuid}:${b.superset ?? ''}`).join();
  useEffect(() => {
    if (loading || !blocksRef.current.length) return;
    saveSupersets(sessionId, Object.fromEntries(blocksRef.current.flatMap((b) => (b.superset != null ? [[b.uuid, b.superset]] : [])))).catch(() => undefined);
  }, [supersets, loading]);

  const patch = (bi: number, fn: (b: Block) => Block) => setBlocks((prev) => prev.map((b, i) => (i === bi ? fn(b) : b)));

  /** `actual`: what was really done, when it differs from the row (a timer ran on it). */
  const logPending = async (bi: number, pi: number, actual?: Partial<DraftSet>): Promise<LoggedResult | null> => {
    const b = blocksRef.current[bi];
    if (!b) return null;
    const row = { ...pendingRows(b)[pi], ...actual };
    // A timer cut short is this set only: the row below keeps what it showed, or
    // every later set would follow the early stop down.
    const nextRow = actual ? pendingRows(b)[pi + 1] : undefined;
    const t = trackingOf(b.exercise);
    let created = await offlineLogSet(sessionId, { exercise_uuid: b.uuid, set_number: nextSetNumber(b.logs), ...draftToLog(t, row) }, LOCAL_FIRST);
    // The server flags records; a set queued offline has no flag until it syncs, so
    // "New best!" never showed offline. Judge it here; the server rechecks on sync.
    if (isOfflineId(created.id) && setDone(created) && (beatsBest(b, created.weight_kg) || beatsBestAssist(b, created.assist_kg))) {
      created = { ...created, is_pr: true };
      markOfflineLogPr(sessionId, created.id).catch(() => undefined);
    }
    patch(bi, (x) => {
      // Later drafts shift up one row; this row's draft is used up.
      const drafts: Record<number, typeof row> = {};
      Object.entries(x.drafts).forEach(([k, v]) => { const n = Number(k); if (n > pi) drafts[n - 1] = v; else if (n < pi) drafts[n] = v; });
      if (nextRow && !drafts[pi]) drafts[pi] = nextRow;
      const bestKg = created.is_pr && created.weight_kg ? Math.max(x.bestKg ?? 0, created.weight_kg) : x.bestKg;
      const bestAssistKg = created.is_pr && created.assist_kg != null ? Math.min(x.bestAssistKg ?? created.assist_kg, created.assist_kg) : x.bestAssistKg;
      return { ...x, logs: [...x.logs, created], drafts, bestKg, bestAssistKg, extraRows: extraRowsAfterLog(x) };
    });
    const restSec = t === 'cardio' ? null : b.planned?.rest_seconds && b.planned.rest_seconds > 0 ? b.planned.rest_seconds : 90;
    return { log: created, pr: !!created.is_pr, restSec };
  };

  const setDraft = (bi: number, pi: number, d: DraftSet) => patch(bi, (b) => ({ ...b, drafts: { ...b.drafts, [pi]: d } }));

  const updateLog = async (bi: number, logId: string, d: DraftSet, rpe?: number | null) => {
    const t = trackingOf(blocksRef.current[bi]?.exercise);
    const updated = await offlineUpdateLog(sessionId, logId, draftToUpdate(t, d, rpe), LOCAL_FIRST);
    patch(bi, (b) => ({ ...b, logs: b.logs.map((l) => (l.id === logId ? { ...l, ...updated } : l)) }));
  };

  const deleteLog = async (bi: number, logId: string) => {
    await offlineDeleteLog(sessionId, logId, LOCAL_FIRST);
    patch(bi, (b) => ({ ...b, logs: b.logs.filter((l) => l.id !== logId) }));
  };

  /** A guided cardio run logged its set elsewhere: show it on its block (added if new). */
  const attachLog = async (uuid: string, log: ExerciseLog) => {
    const known = blocksRef.current.some((b) => b.uuid === uuid);
    const exercise = known ? null : await fetchExerciseWithCache(uuid).catch(() => null);
    setBlocks((prev) => {
      const i = prev.findIndex((b) => b.uuid === uuid);
      if (i < 0) return [...prev, newBlock(uuid, null, exercise, [log], prev.length)];
      if (prev[i].logs.some((l) => l.id === log.id)) return prev;
      return prev.map((b, j) => (j !== i ? b : { ...b, logs: [...b.logs, log], extraRows: extraRowsAfterLog(b) }));
    });
  };

  const addSet = (bi: number) => patch(bi, (b) => ({ ...b, extraRows: b.extraRows + 1 }));
  const removePending = (bi: number) => patch(bi, (b) => ({ ...b, extraRows: b.extraRows - 1 }));

  const addExercises = (list: Exercise[]) =>
    setBlocks((prev) => [...prev, ...list.filter((e) => !prev.some((b) => b.uuid === e.uuid)).map((e, i) => {
      enrich(e.uuid);
      return newBlock(e.uuid, null, e, [], prev.length + i);
    })]);

  const removeBlock = (bi: number) => setBlocks((prev) => {
    const next = prev.filter((_, i) => i !== bi);
    return withGroups(next, tidyGroups(groupsOf(next)));
  });
  /** Undo for a removal. */
  const restoreBlock = (bi: number, b: Block) => setBlocks((prev) => (prev.some((x) => x.uuid === b.uuid) ? prev
    : withGroups([...prev.slice(0, bi), { ...b, superset: null }, ...prev.slice(bi)], tidyGroups(groupsOf([...prev.slice(0, bi), { ...b, superset: null }, ...prev.slice(bi)])))));
  const moveBlock = (from: number, to: number) => setBlocks((prev) => {
    const next = moveItem(prev, from, to);
    return withGroups(next, groupsAfterMove(groupsOf(next), to));
  });
  const supersetWithNext = (bi: number) => setBlocks((prev) => withGroups(prev, linkNext(groupsOf(prev), bi)));
  const leaveSuperset = (bi: number) => setBlocks((prev) => {
    const to = unlinkTarget(groupsOf(prev), bi);
    const next = moveItem(prev.map((b, i) => (i === bi ? { ...b, superset: null } : b)), bi, to);
    return withGroups(next, tidyGroups(groupsOf(next)));
  });
  /** `planned` = targets to carry (a suggested replacement). */
  const swapBlock = (bi: number, e: Exercise, planned?: WorkoutDayExercise) => {
    patch(bi, (b) => {
      const row = planned ?? (todayRun.current && b.planned ? plannedForSwap(e, b.planned) : null);
      return { ...newBlock(e.uuid, row, e, [], bi), key: `${e.uuid}-swap-${b.key}`, superset: b.superset };
    });
    enrich(e.uuid);
  };

  return {
    session, setSession, blocks, loading, error, plannedMissing, planTitle, reload: load,
    logPending, setDraft, updateLog, deleteLog, attachLog, addSet, removePending, addExercises, removeBlock, restoreBlock, moveBlock, swapBlock, supersetWithNext, leaveSuperset,
  };
}
