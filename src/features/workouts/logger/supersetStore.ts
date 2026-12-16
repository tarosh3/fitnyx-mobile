import { idbGetStale, idbSet } from '@/src/lib/cache/indexeddb';
import { cacheKeys, cacheTTL } from '@/src/lib/cache/keys';
import { resolveId } from '@/src/lib/offline/offlineStore';

/**
 * Supersets of the open workout by exercise uuid. The server's session has no place for
 * them, so they live on this phone: they survive reopening, and go into a saved routine.
 */
export interface SessionSupersets {
  sessionId: string;
  groups: Record<string, number>;
}

export const saveSupersets = (sessionId: string, groups: Record<string, number>) =>
  idbSet<SessionSupersets>(cacheKeys.sessionSupersets, { sessionId, groups }, cacheTTL.DAY);

/** This session's supersets (also after an offline id was synced); null = none saved, use the plan's. */
export async function loadSupersets(sessionId: string): Promise<Record<string, number> | null> {
  const saved = await idbGetStale<SessionSupersets>(cacheKeys.sessionSupersets);
  if (!saved) return null;
  if (saved.sessionId === sessionId) return saved.groups;
  const [a, b] = await Promise.all([resolveId(saved.sessionId), resolveId(sessionId)]);
  return a === b ? saved.groups : null;
}
