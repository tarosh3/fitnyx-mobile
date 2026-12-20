import { type DraftSet, logToDraft, prefill, trackingOf } from '@/src/features/workouts/model';
import type { WorkoutDayExercise } from '@/src/lib/api/workoutPlans';
import type { ExerciseLog } from '@/src/lib/api/workoutSessions';
import type { Exercise } from '@/src/types/exercise';

/** One exercise in the live workout. */
export interface Block {
  key: string;
  uuid: string;
  /** The routine/program row; null when the exercise was added during the workout. */
  planned: WorkoutDayExercise | null;
  exercise: Exercise | null;
  logs: ExerciseLog[];
  /** Planned-but-not-done rows beyond the target ("+ Add set"). Negative removes. */
  extraRows: number;
  /** Values the user changed on rows not logged yet, by pending index. */
  drafts: Record<number, DraftSet>;
  /** Top set last time this exercise was done (any workout). */
  last: Partial<DraftSet> | null;
  /** All-time best weight (kg), for "Best 80 kg". */
  bestKg: number | null;
  /** Least help ever taken on an assisted exercise (kg). */
  bestAssistKg?: number | null;
  /** Superset number, shared with its neighbours (see supersets.ts). */
  superset?: number | null;
}

export const defaultSetsFor = (ex: Exercise | null) => (trackingOf(ex) === 'cardio' ? 1 : 3);

const targetSets = (b: Pick<Block, 'planned' | 'exercise'>) => (b.planned ? b.planned.target_sets ?? defaultSetsFor(b.exercise) : 0);

/** Something was done in this set: 500 kg × 0 is no record (the server's UserExerciseLog.Done). */
export const setDone = (l: Partial<Pick<ExerciseLog, 'reps' | 'duration_sec' | 'distance_m'>>) => (l.reps ?? 0) > 0 || (l.duration_sec ?? 0) > 0 || (l.distance_m ?? 0) > 0;

/** Less help than ever on an assisted exercise. Unknown best = no claim. */
export function beatsBestAssist(b: Pick<Block, 'bestAssistKg'>, assistKg: number | null | undefined): boolean {
  return b.bestAssistKg != null && assistKg != null && assistKg < b.bestAssistKg;
}

/** A weight above the all-time best (known from history). Unknown best = no claim. */
export function beatsBest(b: Pick<Block, 'bestKg'>, weightKg: number | null | undefined): boolean {
  return b.bestKg != null && weightKg != null && weightKg > b.bestKg;
}

export function pendingCount(b: Pick<Block, 'planned' | 'logs' | 'extraRows' | 'exercise'>): number {
  return Math.max(0, Math.max(0, targetSets(b) - b.logs.length) + b.extraRows);
}

/**
 * `extraRows` once one more row is logged (`b` is the block before it). A row
 * past the target is an extra row, so logging it uses one up — keeping it made
 * each ticked "+ Add set" row on a planned exercise spawn another (2026-11-04).
 */
export function extraRowsAfterLog(b: Pick<Block, 'planned' | 'logs' | 'extraRows' | 'exercise'>): number {
  return b.logs.length < targetSets(b) ? b.extraRows : Math.max(0, b.extraRows - 1);
}

/**
 * Values each not-yet-logged row shows. Row 1 follows the last set logged in
 * this workout, else the routine target, else last time; each later row
 * follows the row above it (so changing set 2 carries on to set 3).
 */
export function pendingRows(b: Block): DraftSet[] {
  const t = trackingOf(b.exercise);
  const logged = [...b.logs].sort((x, y) => x.set_index - y.set_index);
  let previous: DraftSet | null = logged.length ? logToDraft(logged[logged.length - 1]) : null;
  const out: DraftSet[] = [];
  for (let i = 0; i < pendingCount(b); i++) {
    const row = b.drafts[i] ?? prefill(t, b.planned, previous, b.last);
    out.push(row);
    previous = row;
  }
  return out;
}

export const blockDone = (b: Block) => b.logs.length > 0 && pendingCount(b) === 0;

export function nextSetNumber(logs: Pick<ExerciseLog, 'set_index'>[]): number {
  return logs.reduce((m, l) => Math.max(m, l.set_index), 0) + 1;
}

/** "Next: Bench Press · set 2 · 60 kg × 10" for the rest timer. `at` = the exercise open on screen, when it has sets left. */
export function nextUp(blocks: Block[], describe: (b: Block, d: DraftSet) => string, at = -1): string | null {
  const b = at >= 0 && pendingCount(blocks[at]) > 0 ? blocks[at] : blocks[inTurn(blocks, blocks.findIndex((x) => pendingCount(x) > 0))];
  return b ? `${b.exercise?.title ?? 'Next exercise'} · set ${b.logs.length + 1} · ${describe(b, pendingRows(b)[0])}` : null;
}

/** In a superset the turn goes to the exercise with the fewest sets done, top first. */
function inTurn(blocks: Block[], i: number): number {
  const group = blocks[i]?.superset;
  if (group == null) return i;
  return blocks.reduce((best, b, j) =>
    (b.superset === group && pendingCount(b) > 0 && (pendingCount(blocks[best]) === 0 || b.logs.length < blocks[best].logs.length) ? j : best), i);
}

/** The exercise to do now: the first unfinished one, taking turns inside a superset. */
export const currentIndex = (blocks: Block[]) => inTurn(blocks, blocks.findIndex((b) => !blockDone(b)));

/** Logging a set of `blocks[bi]` leaves its superset partner's set to do: straight on, no rest. */
export function partnerWaits(blocks: Block[], bi: number): boolean {
  const group = blocks[bi]?.superset;
  return group != null && blocks.some((b, j) => j !== bi && b.superset === group && pendingCount(b) > 0 && b.logs.length <= blocks[bi].logs.length);
}

/** Once `log` is added to `blocks[bi]`: whose turn it is in its superset; null when it isn't in one, or the superset is done. */
export function nextInSuperset(blocks: Block[], bi: number, log: ExerciseLog): number | null {
  const group = blocks[bi]?.superset;
  if (group == null) return null;
  const after = blocks.map((b, i) => (i === bi ? { ...b, logs: [...b.logs, log] } : b));
  const next = inTurn(after, blocks.findIndex((b) => b.superset === group));
  return pendingCount(after[next]) > 0 ? next : null;
}
