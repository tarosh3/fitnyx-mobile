const mockQueue: Array<{ id: string; type: string; payload: any; timestamp: number }> = [];

jest.mock('@/src/lib/cache/indexeddb', () => ({
  getOfflineQueue: jest.fn(async () => [...mockQueue]),
  removeFromOfflineQueue: jest.fn(async (id: string) => {
    const i = mockQueue.findIndex((m) => m.id === id);
    if (i !== -1) mockQueue.splice(i, 1);
  }),
  updateOfflineQueue: jest.fn(async (mutator: (q: typeof mockQueue) => typeof mockQueue) => {
    const next = mutator([...mockQueue]);
    mockQueue.length = 0;
    mockQueue.push(...next);
  }),
  addToOfflineQueue: jest.fn(),
}));
jest.mock('@/src/lib/offline/offlineStore', () => {
  const getIdMapping = jest.fn(async (_id: string): Promise<string | null> => null);
  return {
    getIdMapping,
    resolveId: async (id: string) => (id.startsWith('offline-') ? (await getIdMapping(id)) ?? id : id),
    isOfflineId: (id: string) => id.startsWith('offline-'),
    promoteOfflineSession: jest.fn(),
    setIdMapping: jest.fn(async () => {}),
    promoteOfflineLog: jest.fn(),
    deleteOfflineLog: jest.fn(),
    pruneIdMappings: jest.fn(async () => {}),
    clearPersistedSession: jest.fn(),
    cleanupStaleSessions: jest.fn(async () => {}),
  };
});
jest.mock('@/src/lib/api', () => ({ saveMetric: jest.fn() }));
const mockSyncRoamToHealth = jest.fn(async (..._a: unknown[]) => {});
jest.mock('@/src/lib/health', () => ({ syncRoamToHealth: (...a: unknown[]) => mockSyncRoamToHealth(...a) }));
const mockCreateActivity = jest.fn(async (..._a: unknown[]) => ({ id: 'act-1' }));
jest.mock('@/src/lib/api/activities', () => ({ createActivity: (...a: unknown[]) => mockCreateActivity(...a) }));
const mockCreateExercise = jest.fn(async (p: { uuid: string }) => ({ uuid: p.uuid, title: 'Mine' }));
jest.mock('@/src/lib/api/exercises', () => ({ createCustomExercise: (p: { uuid: string }) => mockCreateExercise(p) }));
jest.mock('@/src/lib/offline/exerciseCache', () => ({ cacheExercise: jest.fn(async () => {}) }));
const mockLogSet = jest.fn();
const mockUpdateLog = jest.fn(async (..._a: unknown[]) => ({}));
jest.mock('@/src/lib/api/workoutSessions', () => ({
  logExerciseSet: (...a: unknown[]) => mockLogSet(...a),
  updateExerciseLog: (...a: unknown[]) => mockUpdateLog(...a),
  deleteExerciseLog: jest.fn(),
  sessionAction: jest.fn(),
}));

import { isTransientStatus, onOfflineSync, processOfflineQueue } from '../syncEngine';

const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

function queueLogSet(id: string) {
  mockQueue.push({
    id,
    type: 'LOG_SET',
    payload: { sessionId: 'real-session', exerciseUuid: 'ex', setNumber: 1, reps: 8, weightKg: 50 },
    timestamp: Date.now(),
  });
}

describe('processOfflineQueue', () => {
  beforeEach(() => {
    mockQueue.length = 0;
    mockLogSet.mockReset();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it.each([408, 429, 500, 502, 503])('keeps a mutation queued on transient %i', async (status) => {
    queueLogSet('m1');
    mockLogSet.mockRejectedValue(httpError(status));

    const result = await processOfflineQueue();

    expect(result.failed).toBe(1);
    expect(mockQueue.map((m) => m.id)).toEqual(['m1']);
  });

  it('drops a mutation the server rejects as invalid (400)', async () => {
    queueLogSet('m1');
    mockLogSet.mockRejectedValue(httpError(400));

    await processOfflineQueue();

    expect(mockQueue).toHaveLength(0);
  });

  it('syncs a cardio set with its time and distance', async () => {
    mockQueue.push({
      id: 'c1',
      type: 'LOG_SET',
      payload: { sessionId: 'real-session', exerciseUuid: 'tread', setNumber: 1, reps: 0, durationSec: 1200, distanceM: 3000 },
      timestamp: Date.now(),
    });
    mockLogSet.mockResolvedValue({ id: 'log-c1' });

    await processOfflineQueue();

    expect(mockLogSet).toHaveBeenCalledWith('real-session', expect.objectContaining({
      exercise_uuid: 'tread', actual_reps: 0, actual_duration_sec: 1200, actual_distance_m: 3000,
    }));
    expect(mockQueue).toHaveLength(0);
  });

  it('removes a mutation once it syncs', async () => {
    queueLogSet('m1');
    mockLogSet.mockResolvedValue({ id: 'log-1' });

    const result = await processOfflineQueue();

    expect(result.processed).toBe(1);
    expect(mockQueue).toHaveLength(0);
  });
});

describe('isTransientStatus', () => {
  it('classifies statuses', () => {
    expect([408, 429, 500, 503].every(isTransientStatus)).toBe(true);
    expect([400, 401, 403, 404, 409, 422].some(isTransientStatus)).toBe(false);
  });
});

describe('processOfflineQueue — rejected offline session start', () => {
  const { sessionAction } = jest.requireMock('@/src/lib/api/workoutSessions') as { sessionAction: jest.Mock };
  const { getIdMapping, clearPersistedSession } = jest.requireMock('@/src/lib/offline/offlineStore') as {
    getIdMapping: jest.Mock;
    clearPersistedSession: jest.Mock;
  };

  beforeEach(() => {
    mockQueue.length = 0;
    mockLogSet.mockReset();
    sessionAction.mockReset();
    clearPersistedSession.mockClear();
    getIdMapping.mockResolvedValue(null);
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('drops the sets and actions of a start the server rejects', async () => {
    const t = Date.now();
    mockQueue.push(
      { id: 's', type: 'START_SESSION', payload: { tempId: 'offline-1', startedAt: 'x' }, timestamp: t },
      { id: 'l', type: 'LOG_SET', payload: { sessionId: 'offline-1', exerciseUuid: 'e', setNumber: 1, reps: 5 }, timestamp: t + 1 },
      { id: 'f', type: 'FINISH_SESSION', payload: { sessionId: 'offline-1', timestamp: 'x' }, timestamp: t + 2 },
      { id: 'other', type: 'LOG_SET', payload: { sessionId: 'real-2', exerciseUuid: 'e', setNumber: 1, reps: 5 }, timestamp: t + 3 },
    );
    sessionAction.mockRejectedValue(httpError(400));
    mockLogSet.mockResolvedValue({ id: 'log' });

    await processOfflineQueue();

    expect(mockQueue).toHaveLength(0);
    expect(clearPersistedSession).toHaveBeenCalledWith('offline-1');
    // Unrelated session's set still synced.
    expect(mockLogSet).toHaveBeenCalledTimes(1);
    expect(mockLogSet.mock.calls[0][0]).toBe('real-2');
  });

  it('keeps everything queued when the start fails transiently', async () => {
    const t = Date.now();
    mockQueue.push(
      { id: 's', type: 'START_SESSION', payload: { tempId: 'offline-1', startedAt: 'x' }, timestamp: t },
      { id: 'l', type: 'LOG_SET', payload: { sessionId: 'offline-1', exerciseUuid: 'e', setNumber: 1, reps: 5 }, timestamp: t + 1 },
    );
    sessionAction.mockRejectedValue(httpError(503));

    await processOfflineQueue();

    expect(mockQueue.map((m) => m.id)).toEqual(['s', 'l']);
    expect(clearPersistedSession).not.toHaveBeenCalled();
  });
});

describe('processOfflineQueue — UPDATE_SET', () => {
  beforeEach(() => {
    mockQueue.length = 0;
    mockUpdateLog.mockClear();
  });

  it('syncs an offline edit including RPE and a cleared (0) weight', async () => {
    mockQueue.push({
      id: 'u',
      type: 'UPDATE_SET',
      payload: { sessionId: 'real', logId: 'log-1', reps: 6, weightKg: 0, rpe: 9 },
      timestamp: Date.now(),
    });

    await processOfflineQueue();

    expect(mockUpdateLog).toHaveBeenCalledWith('log-1', { actual_reps: 6, actual_weight_kg: 0, rpe: 9 });
  });
});

describe('processOfflineQueue — SAVE_ACTIVITY', () => {
  beforeEach(() => {
    mockQueue.length = 0;
    mockCreateActivity.mockClear();
  });

  it('uploads a Roam saved while offline and removes it from the queue', async () => {
    const payload = { client_activity_id: 'c1', activity_type: 'run', points: [[1, 2, 0, 5, 0]] };
    mockQueue.push({ id: 'r', type: 'SAVE_ACTIVITY', payload, timestamp: Date.now() });

    await processOfflineQueue();

    expect(mockCreateActivity).toHaveBeenCalledWith(payload);
    expect(mockQueue).toHaveLength(0);
    // Online saves export in upload.ts; offline ones only reach the server here.
    expect(mockSyncRoamToHealth).toHaveBeenCalledWith({ id: 'act-1' });
  });

  it('maps the Roam\'s pending list id to its server id, so a post queued for it can follow', async () => {
    mockQueue.push({ id: 'r', type: 'SAVE_ACTIVITY', payload: { client_activity_id: 'c2', activity_type: 'walk', points: [] }, timestamp: Date.now() });

    await processOfflineQueue();

    expect(jest.requireMock('@/src/lib/offline/offlineStore').setIdMapping).toHaveBeenCalledWith('pending-c2', 'act-1');
  });
});

describe('custom exercises created offline', () => {
  beforeEach(() => {
    mockQueue.length = 0;
    mockLogSet.mockReset();
    mockCreateExercise.mockReset();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  function queueCustom() {
    mockQueue.push({ id: 'c1', type: 'CREATE_EXERCISE', payload: { uuid: 'ex', title: 'Mine', tracking_type: 'reps', suggest: false }, timestamp: 1 });
    mockQueue.push({ id: 'm1', type: 'LOG_SET', payload: { sessionId: 'real-session', exerciseUuid: 'ex', setNumber: 1, reps: 8 }, timestamp: 2 });
    mockQueue.push({ id: 'm2', type: 'LOG_SET', payload: { sessionId: 'real-session', exerciseUuid: 'other', setNumber: 1, reps: 8 }, timestamp: 3 });
  }

  it('creates the exercise before logging its sets', async () => {
    queueCustom();
    const order: string[] = [];
    mockCreateExercise.mockImplementation(async (p) => { order.push('create'); return { uuid: p.uuid, title: 'Mine' }; });
    mockLogSet.mockImplementation(async (_s: string, d: { exercise_uuid: string }) => { order.push(`log:${d.exercise_uuid}`); return { id: `srv-${d.exercise_uuid}` }; });

    await processOfflineQueue();

    expect(order).toEqual(['create', 'log:ex', 'log:other']);
    expect(mockQueue).toHaveLength(0);
  });

  it('holds its sets while the create can’t reach the server', async () => {
    queueCustom();
    mockCreateExercise.mockRejectedValue(new Error('Network request failed'));
    mockLogSet.mockResolvedValue({ id: 'srv' });

    await processOfflineQueue();

    expect(mockLogSet).toHaveBeenCalledTimes(1); // only the set for another exercise
    expect(mockQueue.map((m) => m.id)).toEqual(['c1', 'm1']);
  });

  it('drops its sets when the server refuses the exercise', async () => {
    queueCustom();
    mockCreateExercise.mockRejectedValue(httpError(409));
    mockLogSet.mockResolvedValue({ id: 'srv' });

    const result = await processOfflineQueue();

    expect(mockLogSet).toHaveBeenCalledTimes(1);
    expect(mockQueue).toHaveLength(0);
    expect(result.errors.map((e) => e.mutation.id)).toEqual(['c1', 'm1']);
  });
});

describe('live workout sets', () => {
  const { sessionAction } = jest.requireMock('@/src/lib/api/workoutSessions') as { sessionAction: jest.Mock };

  beforeEach(() => {
    mockQueue.length = 0;
    mockLogSet.mockReset();
    sessionAction.mockReset();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('holds a finish while an earlier set of that workout has to retry', async () => {
    queueLogSet('m1');
    mockQueue.push({ id: 'f1', type: 'FINISH_SESSION', payload: { sessionId: 'real-session', timestamp: 'x' }, timestamp: Date.now() + 1 });
    mockLogSet.mockRejectedValue(new Error('Network request failed'));

    await processOfflineQueue();

    expect(sessionAction).not.toHaveBeenCalled();
    expect(mockQueue.map((m) => m.id)).toEqual(['m1', 'f1']);
  });

  it('doesn’t refetch screens when only live sets synced', async () => {
    const listener = jest.fn();
    const off = onOfflineSync(listener);
    mockQueue.push({ id: 'l1', type: 'LOG_SET', payload: { sessionId: 'real-session', exerciseUuid: 'ex', setNumber: 1, reps: 8, live: true }, timestamp: 1 });
    mockLogSet.mockResolvedValue({ id: 'srv' });
    await processOfflineQueue();
    expect(listener).not.toHaveBeenCalled();

    queueLogSet('m1');
    await processOfflineQueue();
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('a second call during a run waits for it, including the extra pass', async () => {
    let release!: () => void;
    mockLogSet.mockImplementationOnce(() => new Promise((r) => { release = () => r({ id: 'srv-1' }); }));
    mockLogSet.mockResolvedValue({ id: 'srv-2' });
    queueLogSet('m1');
    const first = processOfflineQueue();
    await new Promise((r) => setTimeout(r, 0));
    mockQueue.push({ id: 'm2', type: 'LOG_SET', payload: { sessionId: 'real-session', exerciseUuid: 'ex', setNumber: 2, reps: 8 }, timestamp: Date.now() + 1 });
    const second = processOfflineQueue();
    release();

    await expect(second).resolves.toMatchObject({ processed: 2 });
    await first;
    expect(mockQueue).toHaveLength(0);
  });
});

describe('offline start when the server already has an open workout', () => {
  const { sessionAction } = jest.requireMock('@/src/lib/api/workoutSessions') as { sessionAction: jest.Mock };
  const { promoteOfflineSession } = jest.requireMock('@/src/lib/offline/offlineStore') as { promoteOfflineSession: jest.Mock };
  const conflict = (id: string) => Object.assign(new Error('HTTP 409'), { status: 409, data: { session: { id } } });

  beforeEach(() => {
    mockQueue.length = 0;
    mockLogSet.mockReset();
    sessionAction.mockReset();
    promoteOfflineSession.mockClear();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it("waits while the open workout's own finish has to retry, instead of merging into it", async () => {
    const t = Date.now();
    mockQueue.push(
      { id: 'fA', type: 'FINISH_SESSION', payload: { sessionId: 'real-A', timestamp: 'x' }, timestamp: t },
      { id: 'sB', type: 'START_SESSION', payload: { tempId: 'offline-B', startedAt: 'y' }, timestamp: t + 1 },
    );
    sessionAction.mockImplementation(async (action: string) => {
      if (action === 'finish') throw new Error('Network request failed');
      throw conflict('real-A');
    });

    await processOfflineQueue();

    expect(promoteOfflineSession).not.toHaveBeenCalled();
    expect(mockQueue.map((m) => m.id)).toEqual(['fA', 'sB']);
  });

  it('joins the open workout when nothing of it is waiting (a start that timed out but reached the server)', async () => {
    mockQueue.push({ id: 'sB', type: 'START_SESSION', payload: { tempId: 'offline-B', startedAt: 'y' }, timestamp: Date.now() });
    sessionAction.mockRejectedValue(conflict('real-B'));

    await processOfflineQueue();

    expect(promoteOfflineSession).toHaveBeenCalledWith('offline-B', 'real-B');
    expect(mockQueue).toHaveLength(0);
  });
});
