// Water, reminders, units and Filo's language live on the phone. This keeps a
// copy on the server, so a reinstall, a new phone or signing back in doesn't
// start from zero (3.75 L of water became 0, reported 2026-12-20).

import AsyncStorage from '@react-native-async-storage/async-storage';

import { getBackup, putBackup, type BackupData } from '@/src/lib/api/backup';
import { cacheGetStale, cacheKeys, cacheSet, cacheTTL } from '@/src/lib/cache';
import { isDefinitelyOffline } from '@/src/lib/network';
import { BACKUP_PREF_KEYS } from '@/src/lib/prefs';
import { REMINDERS_KEY } from '@/src/lib/reminderKeys';
import { WATER_DAY_PREFIX, WATER_GOAL_KEY, ymd } from '@/src/lib/water';

/** Older days of water stay on the phone only: the server caps a backup at 96 KB. */
const WATER_DAYS = 60;

/** Which stored keys belong in the backup, of all the app's keys. */
export function backupKeys(all: readonly string[], today: Date = new Date()): string[] {
  const oldest = new Date(today);
  oldest.setDate(today.getDate() - WATER_DAYS);
  const from = WATER_DAY_PREFIX + ymd(oldest);
  const single = new Set<string>([WATER_GOAL_KEY, REMINDERS_KEY, ...BACKUP_PREF_KEYS]);
  return all.filter((k) => single.has(k) || (k.startsWith(WATER_DAY_PREFIX) && k >= from)).sort();
}

async function readPhone(): Promise<BackupData> {
  const keys = backupKeys(await AsyncStorage.getAllKeys());
  const pairs = await AsyncStorage.multiGet(keys);
  return Object.fromEntries(pairs.filter((p): p is [string, string] => typeof p[1] === 'string'));
}

/** Backup entries this phone doesn't have yet. What's on the phone always wins. */
export function missingFrom(phone: BackupData, saved: BackupData | null): [string, string][] {
  const allowed = new Set(backupKeys(Object.keys(saved ?? {})));
  return Object.entries(saved ?? {}).filter(([k, v]) => allowed.has(k) && typeof v === 'string' && !(k in phone));
}

/** Same data, same text: the database hands keys back in its own order. */
const textOf = (d: BackupData) => JSON.stringify(Object.entries(d).sort(([a], [b]) => (a < b ? -1 : 1)));

let running: Promise<void> | null = null;

/**
 * Once per sign-in: bring the saved copy back. After that: send the phone's
 * copy when it changed. Nothing is sent before the copy was read, so an empty
 * new phone can't replace a full backup. Never throws.
 */
export function syncBackup(userId: string): Promise<void> {
  running ??= run(userId).catch(() => undefined).finally(() => { running = null; });
  return running;
}

async function run(userId: string): Promise<void> {
  if (await isDefinitelyOffline()) return;
  const key = cacheKeys.backupState(userId);
  // The text last known to be on the server; null until this sign-in has read it.
  const known = await cacheGetStale<string>(key);
  let sent = known;
  if (known == null) {
    const saved = await getBackup(); // an older server answers 404: try again next time
    const back = missingFrom(await readPhone(), saved);
    if (back.length) await AsyncStorage.multiSet(back);
    sent = textOf(saved ?? {});
    await cacheSet(key, sent, cacheTTL.DAY);
    if (back.some(([k]) => k === REMINDERS_KEY)) {
      const { rescheduleAll } = require('@/src/lib/reminders') as typeof import('@/src/lib/reminders');
      await rescheduleAll().catch(() => undefined);
    }
  }
  const phone = await readPhone();
  const text = textOf(phone);
  if (text === sent || (!Object.keys(phone).length && sent === '[]')) return;
  await putBackup(phone);
  await cacheSet(key, text, cacheTTL.DAY);
}
