import { reportUsage } from '@/src/lib/api/usage';
import { cacheGetStale, cacheKeys, cacheSet } from '@/src/lib/cache';
import { isDefinitelyOffline } from '@/src/lib/network';
import { addCounts, isEmpty, type UsageCounts, type UsageFeature } from './model';

/** Reports are at least this far apart (the server takes 30 an hour). */
export const MIN_GAP_MS = 5 * 60_000;

// Whose opens are being counted; null = signed out or switched off: count nothing.
let userId: string | null = null;
let counts: UsageCounts = {};
// The saved counts are merged in; saving earlier would overwrite them.
let loaded = false;
let lastSent = 0;
let inflight: Promise<void> | null = null;

const save = () => {
  if (userId && loaded) cacheSet(cacheKeys.usageCounts(userId), counts, 0).catch(() => undefined);
};

/** Starts counting for this user, with what an earlier run couldn't send. */
export async function setUsageUser(id: string | null): Promise<void> {
  if (id === userId) return;
  userId = id;
  counts = {};
  loaded = false;
  lastSent = 0;
  if (!id) return;
  const saved = await cacheGetStale<UsageCounts>(cacheKeys.usageCounts(id)).catch(() => null);
  if (userId !== id) return;
  if (saved) counts = addCounts(saved, counts);
  loaded = true;
  save();
}

/** One more open of a feature. Never throws and never waits: it must not slow a tap. */
export function countUse(feature: UsageFeature): void {
  if (!userId) return;
  counts = addCounts(counts, { [feature]: 1 });
  save();
}

/** Sends what's counted; kept for later when offline or the server can't take it now. */
export function flushUsage(now = Date.now()): Promise<void> {
  inflight ??= (async () => {
    const owner = userId;
    if (!owner || !loaded || isEmpty(counts) || now - lastSent < MIN_GAP_MS || (await isDefinitelyOffline())) return;
    const sending = counts;
    counts = {};
    lastSent = now;
    try {
      await reportUsage(sending);
    } catch (e) {
      const status = (e as { status?: number })?.status;
      // Put back what may work later. A 4xx won't (an older backend has no such route): drop it.
      const later = !status || status >= 500 || status === 401 || status === 429;
      if (later && owner === userId) counts = addCounts(sending, counts);
    }
    if (owner === userId) save();
  })().finally(() => { inflight = null; });
  return inflight;
}

/** Test helper. */
export function _resetUsage() {
  userId = null;
  counts = {};
  loaded = false;
  lastSent = 0;
  inflight = null;
}
