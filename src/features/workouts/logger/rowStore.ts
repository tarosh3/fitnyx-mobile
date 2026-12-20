import { extraRowsAfterLog, type Block } from '@/src/features/workouts/logger/rows';
import type { DraftSet } from '@/src/features/workouts/model';
import { idbGetStale, idbSet } from '@/src/lib/cache/indexeddb';
import { cacheKeys, cacheTTL } from '@/src/lib/cache/keys';
import { resolveId } from '@/src/lib/offline/offlineStore';

/**
 * The open workout's rows that aren't logged yet. The server only knows logged sets, so
 * exercises added on the way, extra rows and changed numbers were gone after a restart.
 */
export interface SavedRow {
  uuid: string;
  /** False for an exercise added during the workout. */
  planned: boolean;
  /** Sets logged when this was saved; `extraRows` belongs to that count. */
  logged: number;
  extraRows: number;
  drafts: Record<number, DraftSet>;
}

interface SavedRows {
  sessionId: string;
  rows: SavedRow[];
  /** Planned exercises the user took out or swapped. */
  removed: string[];
}

export const toSaved = (blocks: Block[]): SavedRow[] =>
  blocks.map((b) => ({ uuid: b.uuid, planned: !!b.planned, logged: b.logs.length, extraRows: b.extraRows, drafts: b.drafts }));

export const saveRows = (sessionId: string, rows: SavedRow[], removed: string[]) =>
  idbSet<SavedRows>(cacheKeys.sessionRows, { sessionId, rows, removed }, cacheTTL.DAY);

/** What was saved for this session (also after an offline id was synced); null = nothing. */
export async function loadRows(sessionId: string): Promise<SavedRows | null> {
  const saved = await idbGetStale<SavedRows>(cacheKeys.sessionRows);
  if (!saved) return null;
  if (saved.sessionId === sessionId) return saved;
  const [a, b] = await Promise.all([resolveId(saved.sessionId), resolveId(sessionId)]);
  return a === b ? saved : null;
}

/** The saved rows put back on freshly loaded blocks, in the order they were in. */
export function restoreRows(blocks: Block[], saved: SavedRow[] | undefined): Block[] {
  if (!saved?.length) return blocks;
  const place = new Map(saved.map((r, i) => [r.uuid, i]));
  return blocks
    .map((b) => {
      const r = saved[place.get(b.uuid) ?? -1];
      if (!r) return b;
      // Sets logged since (a guided run, another phone) used up rows; their drafts no longer line up.
      let at = { ...b, logs: b.logs.slice(0, Math.min(r.logged, b.logs.length)), extraRows: r.extraRows };
      for (let n = r.logged; n < b.logs.length; n++) at = { ...at, extraRows: extraRowsAfterLog(at), logs: b.logs.slice(0, n + 1) };
      return { ...b, extraRows: at.extraRows, drafts: r.logged === b.logs.length ? r.drafts : {} };
    })
    .map((b, i) => ({ b, at: place.get(b.uuid) ?? saved.length + i }))
    .sort((x, y) => x.at - y.at)
    .map((x) => x.b);
}
