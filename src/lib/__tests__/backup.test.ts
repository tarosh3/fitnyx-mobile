import AsyncStorage from '@react-native-async-storage/async-storage';

import { getBackup, putBackup } from '@/src/lib/api/backup';
import { backupKeys, missingFrom, syncBackup } from '@/src/lib/backup';
import { cacheClear } from '@/src/lib/cache';
import { addEntry, getDay, sumMl, ymd } from '@/src/lib/water';

jest.mock('@/src/lib/api/backup', () => ({ getBackup: jest.fn(), putBackup: jest.fn(async () => undefined) }));
jest.mock('@/src/lib/network', () => ({ isDefinitelyOffline: jest.fn(async () => false) }));
jest.mock('@/src/lib/reminders', () => ({ rescheduleAll: jest.fn(async () => undefined) }));

const get = jest.mocked(getBackup);
const put = jest.mocked(putBackup);
const { rescheduleAll } = jest.requireMock('@/src/lib/reminders') as { rescheduleAll: jest.Mock };
const day = `fitnyx:water:day:${ymd()}`;

beforeEach(async () => {
  await AsyncStorage.clear();
  await cacheClear();
  jest.clearAllMocks();
  put.mockResolvedValue(undefined);
});

it('takes the last 60 days of water and the settings, nothing else', () => {
  const today = new Date(2026, 11, 20);
  expect(backupKeys([
    'fitnyx:water:day:2026-12-20', 'fitnyx:water:day:2026-10-21', 'fitnyx:water:day:2026-10-20', 'fitnyx:water:goal-ml',
    'fitnyx:reminders:v1', 'fitnyx:unit:weight', 'fitnyx:health:sync', 'fitnyx-theme', 'sb-auth-token',
  ], today)).toEqual(['fitnyx:reminders:v1', 'fitnyx:unit:weight', 'fitnyx:water:day:2026-10-21', 'fitnyx:water:day:2026-12-20', 'fitnyx:water:goal-ml']);
});

it('never takes a key it doesn’t know from the server', () => {
  expect(missingFrom({}, { 'sb-auth-token': 'x', 'fitnyx:water:goal-ml': '3000' })).toEqual([['fitnyx:water:goal-ml', '3000']]);
});

it('brings water and reminders back on a new phone', async () => {
  get.mockResolvedValue({ [day]: JSON.stringify({ date: ymd(), entries: [{ id: 'a', amountMl: 3750, loggedAt: '' }] }), 'fitnyx:reminders:v1': '[]' });
  await syncBackup('u1');
  expect(sumMl(await getDay(ymd()))).toBe(3750);
  expect(rescheduleAll).toHaveBeenCalledTimes(1);
  expect(put).not.toHaveBeenCalled(); // nothing new to send
});

it('keeps what the phone has, then sends only changes', async () => {
  await addEntry(500);
  get.mockResolvedValue({ [day]: '{"date":"x","entries":[]}' });
  await syncBackup('u1');
  expect(sumMl(await getDay(ymd()))).toBe(500);
  expect(put).toHaveBeenCalledTimes(1);
  await syncBackup('u1');
  expect(put).toHaveBeenCalledTimes(1);
  await addEntry(250);
  await syncBackup('u1');
  expect(put).toHaveBeenCalledTimes(2);
  expect(get).toHaveBeenCalledTimes(1);
});

it('never sends an empty phone’s copy before the saved one was read', async () => {
  get.mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 }));
  await addEntry(250);
  await syncBackup('u1');
  await syncBackup('u1');
  expect(put).not.toHaveBeenCalled();
  expect(get).toHaveBeenCalledTimes(2);
});
