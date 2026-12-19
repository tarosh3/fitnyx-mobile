import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';

// End-to-end over the real offline store + queue: a workout started offline,
// synced on reconnect, then continued online under its offline id.

let mockServerLogId = 0;
const mockApi = {
  sessionAction: jest.fn(async (action: string, _args: unknown) =>
    action === 'start' ? { id: 'srv-session', status: 'in_progress' } : { id: 'srv-session' },
  ),
  logExerciseSet: jest.fn(async (..._args: unknown[]) => ({ id: `srv-log-${++mockServerLogId}` })),
  updateExerciseLog: jest.fn(async (id: string, _data: unknown) => ({ id })),
  deleteExerciseLog: jest.fn(async (_id: string) => undefined),
};
jest.mock('@/src/lib/api/workoutSessions', () => ({
  ...jest.requireActual('@/src/lib/api/workoutSessions'),
  sessionAction: (action: string, args: unknown) => mockApi.sessionAction(action, args),
  logExerciseSet: (...args: unknown[]) => mockApi.logExerciseSet(...args),
  updateExerciseLog: (id: string, data: unknown) => mockApi.updateExerciseLog(id, data),
  deleteExerciseLog: (id: string) => mockApi.deleteExerciseLog(id),
}));
jest.mock('@/src/lib/api', () => ({ saveMetric: jest.fn() }));
jest.mock('@/src/lib/api/activities', () => ({ createActivity: jest.fn() }));

import { getOfflineQueue } from '@/src/lib/cache/indexeddb';
import {
  offlineDeleteLog,
  offlineFinishSession,
  offlineLogSet,
  offlinePauseSession,
  offlineResumeSession,
  offlineStartSession,
  offlineUpdateLog,
} from '../offlineApi';
import { getActiveOfflineSessionId, getOfflineLogs, getOfflineSession, persistSessionState } from '../offlineStore';
import { processOfflineQueue } from '../syncEngine';

const setOnline = (online: boolean) =>
  (NetInfo.fetch as jest.Mock).mockResolvedValue({ isConnected: online, isInternetReachable: online });

const set = (n: number, reps = 8) => ({ exercise_uuid: 'squat', set_number: n, actual_reps: reps, actual_weight_kg: 60 });

beforeEach(async () => {
  await AsyncStorage.clear();
  mockServerLogId = 0;
  Object.values(mockApi).forEach((fn) => fn.mockClear());
});

afterAll(() => setOnline(true));

it('keeps confirmed pause time when the next resume happens offline', async () => {
  const running = {
    id: 's-pause', user_id: 'u1', status: 'in_progress' as const, total_duration_sec: 60,
    started_at: new Date().toISOString(), last_resumed_at: new Date().toISOString(),
    created_at: new Date().toISOString(), workout_date: '2026-10-14',
  };
  await persistSessionState(running, []);
  setOnline(true);
  mockApi.sessionAction.mockResolvedValueOnce({ ...running, status: 'paused', total_duration_sec: 125 } as any);
  await offlinePauseSession(running.id);
  expect((await getOfflineSession(running.id))?.total_duration_sec).toBe(125);
  setOnline(false);
  const resumed = await offlineResumeSession(running.id);
  expect(resumed.total_duration_sec).toBe(125);
  expect(resumed.status).toBe('in_progress');
});

it('continues an offline-started workout online after it syncs', async () => {
  setOnline(false);
  const session = await offlineStartSession({ workout_plan_id: 'p', workout_day_id: 'd' } as never);
  const offlineSet = await offlineLogSet(session.id, set(1));

  setOnline(true);
  await processOfflineQueue();
  expect(await getOfflineQueue()).toHaveLength(0);
  expect(mockApi.logExerciseSet).toHaveBeenCalledWith('srv-session', expect.anything());
  expect(await getActiveOfflineSessionId()).toBe('srv-session');

  // The screen still holds the offline ids; everything goes straight to the server.
  await offlineLogSet(session.id, set(2));
  expect(mockApi.logExerciseSet).toHaveBeenLastCalledWith('srv-session', expect.anything());

  await offlineUpdateLog(session.id, offlineSet.id, { actual_reps: 10 });
  expect(mockApi.updateExerciseLog).toHaveBeenCalledWith('srv-log-1', { actual_reps: 10 });

  await offlineDeleteLog(session.id, offlineSet.id);
  expect(mockApi.deleteExerciseLog).toHaveBeenCalledWith('srv-log-1');

  await offlineFinishSession(session.id);
  expect(mockApi.sessionAction).toHaveBeenLastCalledWith('finish', expect.objectContaining({ sessionId: 'srv-session' }));
  expect(await getOfflineQueue()).toHaveLength(0);
});

it('queues actions on a synced session against its server id when offline again', async () => {
  setOnline(false);
  const session = await offlineStartSession({ workout_plan_id: 'p', workout_day_id: 'd' } as never);
  setOnline(true);
  await processOfflineQueue();

  setOnline(false);
  await offlineLogSet(session.id, set(1));
  await offlineFinishSession(session.id);

  setOnline(true);
  await processOfflineQueue();
  expect(await getOfflineQueue()).toHaveLength(0);
  expect(mockApi.logExerciseSet).toHaveBeenCalledWith('srv-session', expect.anything());
  expect(mockApi.sessionAction).toHaveBeenLastCalledWith('finish', expect.objectContaining({ sessionId: 'srv-session' }));
});

it('applies an edit made while the set was syncing', async () => {
  setOnline(false);
  const session = await offlineStartSession({ workout_plan_id: 'p', workout_day_id: 'd' } as never);
  const offlineSet = await offlineLogSet(session.id, set(1, 8));

  mockApi.logExerciseSet.mockImplementationOnce(async () => {
    await offlineUpdateLog(session.id, offlineSet.id, { actual_reps: 12 }); // still offline-routed: set not synced
    return { id: 'srv-log-x' };
  });
  setOnline(true);
  await processOfflineQueue();

  expect(mockApi.updateExerciseLog).toHaveBeenCalledWith('srv-log-x', expect.objectContaining({ actual_reps: 12 }));
  expect(await getOfflineQueue()).toHaveLength(0);
});

it('deletes a set removed while it was syncing', async () => {
  setOnline(false);
  const session = await offlineStartSession({ workout_plan_id: 'p', workout_day_id: 'd' } as never);
  const offlineSet = await offlineLogSet(session.id, set(1));

  mockApi.logExerciseSet.mockImplementationOnce(async () => {
    await offlineDeleteLog(session.id, offlineSet.id);
    return { id: 'srv-log-y' };
  });
  setOnline(true);
  await processOfflineQueue();

  expect(mockApi.deleteExerciseLog).toHaveBeenCalledWith('srv-log-y');
  expect(await getOfflineLogs('srv-session')).toHaveLength(0);
});

it('keeps a set saved online when the network drops and the app restarts offline', async () => {
  const running = {
    id: 'srv-drop', user_id: 'u1', status: 'in_progress' as const, total_duration_sec: 0,
    started_at: new Date().toISOString(), last_resumed_at: new Date().toISOString(),
    created_at: new Date().toISOString(), workout_date: '2026-11-04',
  };
  // Opened online with no sets yet: the crash-recovery copy is empty.
  await persistSessionState(running, []);
  setOnline(true);
  mockApi.logExerciseSet.mockImplementationOnce(async () => ({ id: 'srv-log-online', set_index: 1, reps: 8, weight_kg: 60 }) as never);
  await offlineLogSet(running.id, set(1));

  // The network goes; the next set is queued.
  setOnline(false);
  await offlineLogSet(running.id, set(2));
  const logs = await getOfflineLogs(running.id);
  expect(logs.map((l) => l.id)).toEqual(['srv-log-online', expect.stringMatching(/^offline-/)]);

  // Editing the online set while offline works and queues the change.
  const edited = await offlineUpdateLog(running.id, 'srv-log-online', { actual_reps: 10 });
  expect(edited.reps).toBe(10);
  expect((await getOfflineQueue()).map((m) => m.type)).toEqual(['LOG_SET', 'UPDATE_SET']);
});

describe('local-first sets (live logger)', () => {
  const running = () => ({
    id: 'srv-live', user_id: 'u1', status: 'in_progress' as const, total_duration_sec: 0,
    started_at: new Date(Date.now() - 60_000).toISOString(), last_resumed_at: new Date(Date.now() - 60_000).toISOString(),
    created_at: new Date().toISOString(), workout_date: '2026-11-29',
  });

  it('saves on the phone and queues without waiting for the server, even online', async () => {
    await persistSessionState(running(), []);
    setOnline(true);

    const log = await offlineLogSet('srv-live', set(1), { localFirst: true });
    expect(log.id).toMatch(/^offline-/);
    expect(mockApi.logExerciseSet).not.toHaveBeenCalled();
    expect(await getOfflineLogs('srv-live')).toHaveLength(1);

    const edited = await offlineUpdateLog('srv-live', log.id, { actual_reps: 12 }, { localFirst: true });
    expect(edited.reps).toBe(12);
    expect(mockApi.updateExerciseLog).not.toHaveBeenCalled();

    const queue = await getOfflineQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ type: 'LOG_SET', payload: { reps: 12, live: true } });
  });

  it('edits and deletes a synced set on the phone too, queuing the change', async () => {
    await persistSessionState(running(), [{ id: 'srv-log-a', session_id: 'srv-live', exercise_uuid: 'squat', set_index: 1, reps: 8, created_at: new Date().toISOString() } as never]);
    setOnline(true);

    await offlineUpdateLog('srv-live', 'srv-log-a', { actual_reps: 9 }, { localFirst: true });
    await offlineDeleteLog('srv-live', 'srv-log-a', { localFirst: true });
    expect(mockApi.updateExerciseLog).not.toHaveBeenCalled();
    expect(mockApi.deleteExerciseLog).not.toHaveBeenCalled();
    expect((await getOfflineQueue()).map((m) => m.type)).toEqual(['UPDATE_SET', 'DELETE_SET']);
  });

  it('sends queued sets before finishing, so the server scores the whole workout', async () => {
    await persistSessionState(running(), []);
    setOnline(true);
    await offlineLogSet('srv-live', set(1), { localFirst: true });
    await offlineLogSet('srv-live', set(2), { localFirst: true });

    await offlineFinishSession('srv-live');

    expect(mockApi.logExerciseSet).toHaveBeenCalledTimes(2);
    expect(mockApi.sessionAction).toHaveBeenCalledWith('finish', expect.objectContaining({ sessionId: 'srv-live' }));
    expect(Math.max(...mockApi.logExerciseSet.mock.invocationCallOrder)).toBeLessThan(Math.min(...mockApi.sessionAction.mock.invocationCallOrder));
    expect(await getOfflineQueue()).toHaveLength(0);
  });

  it('queues the finish behind sets that still can’t be sent', async () => {
    await persistSessionState(running(), []);
    setOnline(true);
    await offlineLogSet('srv-live', set(1), { localFirst: true });
    mockApi.logExerciseSet.mockRejectedValueOnce(new Error('Network request failed'));

    const finished = await offlineFinishSession('srv-live');

    expect(finished.status).toBe('completed');
    expect(mockApi.sessionAction).not.toHaveBeenCalled();
    expect((await getOfflineQueue()).map((m) => m.type)).toEqual(['LOG_SET', 'FINISH_SESSION']);
  });
});

describe('server down behind its gateway (502-504)', () => {
  const gatewayDown = (status = 502) => Object.assign(new Error('Bad Gateway'), { status });

  it('starts the clock and finishes on the phone, then sends both once the server answers', async () => {
    const ready = {
      id: 's-down', user_id: 'u1', status: 'paused' as const, total_duration_sec: 0,
      started_at: new Date().toISOString(), created_at: new Date().toISOString(), workout_date: '2026-12-20',
    };
    await persistSessionState(ready, []);
    setOnline(true);
    mockApi.sessionAction.mockRejectedValueOnce(gatewayDown());
    expect((await offlineResumeSession(ready.id)).status).toBe('in_progress');
    mockApi.sessionAction.mockRejectedValue(gatewayDown(503));
    expect((await offlineFinishSession(ready.id)).status).toBe('completed');
    expect((await getOfflineQueue()).map((m) => m.type)).toEqual(['RESUME_SESSION', 'FINISH_SESSION']);

    mockApi.sessionAction.mockReset();
    mockApi.sessionAction.mockImplementation(async () => ({ id: ready.id }));
    await processOfflineQueue();
    expect(mockApi.sessionAction.mock.calls.map(([a]) => a)).toEqual(['resume', 'finish']);
    expect(await getOfflineQueue()).toHaveLength(0);
  });

  it('still reports a real refusal', async () => {
    setOnline(true);
    mockApi.sessionAction.mockRejectedValueOnce(gatewayDown(403));
    await expect(offlineFinishSession('s-refused')).rejects.toMatchObject({ status: 403 });
    expect(await getOfflineQueue()).toHaveLength(0);
  });
});
