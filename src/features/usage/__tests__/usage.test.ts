const mockReport = jest.fn();
const mockSaved = new Map<string, unknown>();
let mockOffline = false;
jest.mock('@/src/lib/api/usage', () => ({ reportUsage: (c: unknown) => mockReport(c) }));
jest.mock('@/src/lib/network', () => ({ isDefinitelyOffline: () => Promise.resolve(mockOffline) }));
jest.mock('@/src/lib/cache', () => ({
  cacheKeys: { usageCounts: (id: string) => `usage:${id}` },
  cacheGetStale: (k: string) => Promise.resolve(mockSaved.get(k) ?? null),
  cacheSet: (k: string, v: unknown) => { mockSaved.set(k, v); return Promise.resolve(); },
}));

import { addCounts, featureForPath, MAX_PER_REPORT, USAGE_FEATURES } from '../model';
import { _resetUsage, countUse, flushUsage, MIN_GAP_MS, setUsageUser } from '../store';

const T = 1_000_000_000;

beforeEach(() => {
  _resetUsage();
  mockSaved.clear();
  mockOffline = false;
  mockReport.mockReset().mockResolvedValue(undefined);
});

describe('featureForPath', () => {
  it.each([
    ['/', 'home'], ['/workouts', 'workouts'], ['/workouts/session/abc', 'logger'], ['/workouts/routine/edit', 'routine_edit'],
    ['/workouts/routine/abc', 'routine'], ['/workouts/history/abc', 'history'], ['/roam', 'roam'], ['/roam/record', 'roam_record'],
    ['/roam/heatmap', 'roam'], ['/roam/123', 'roam_detail'], ['/dashboard', 'progress'], ['/dashboard/stats', 'body_stats'],
    ['/diet', 'diet'], ['/diet/log', 'diet_log'], ['/diet/meal/2', 'diet'], ['/squads', 'squads'], ['/settings/coach-memory', 'settings'], ['/me', 'profile'],
  ])('%s is %s', (path, feature) => expect(featureForPath(path)).toBe(feature));

  it('leaves sign-in and legal pages out', () => {
    ['/login', '/signup', '/onboarding', '/privacy-policy', '/delete-account'].forEach((p) => expect(featureForPath(p)).toBeNull());
  });

  it('only gives names the server knows, each once', () => {
    expect(new Set(USAGE_FEATURES).size).toBe(USAGE_FEATURES.length);
  });
});

it('adds up and caps a runaway count', () => {
  expect(addCounts({ home: 2 }, { home: 1, roam: 4 })).toEqual({ home: 3, roam: 4 });
  expect(addCounts({ home: MAX_PER_REPORT }, { home: 5 }).home).toBe(MAX_PER_REPORT);
});

describe('store', () => {
  it('counts nothing while signed out', async () => {
    countUse('home');
    await flushUsage(T);
    expect(mockReport).not.toHaveBeenCalled();
  });

  it('sends the totals once, then waits for new ones and the gap', async () => {
    await setUsageUser('u1');
    countUse('home');
    countUse('home');
    countUse('roam');
    await flushUsage(T);
    expect(mockReport).toHaveBeenCalledWith({ home: 2, roam: 1 });
    await flushUsage(T + MIN_GAP_MS);
    expect(mockReport).toHaveBeenCalledTimes(1); // nothing new
    countUse('diet');
    await flushUsage(T + 1000);
    expect(mockReport).toHaveBeenCalledTimes(1); // too soon
    await flushUsage(T + MIN_GAP_MS);
    expect(mockReport).toHaveBeenLastCalledWith({ diet: 1 });
  });

  it('keeps counts through offline, a server error and a restart', async () => {
    await setUsageUser('u1');
    countUse('home');
    mockOffline = true;
    await flushUsage(T);
    expect(mockReport).not.toHaveBeenCalled();
    mockOffline = false;
    mockReport.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 503 }));
    await flushUsage(T);
    _resetUsage(); // the app was killed
    const opening = setUsageUser('u1');
    countUse('home'); // counted while the saved copy is still loading
    await opening;
    await flushUsage(T);
    expect(mockReport).toHaveBeenLastCalledWith({ home: 2 });
  });

  it('drops a report the server will never take (an older backend)', async () => {
    await setUsageUser('u1');
    countUse('home');
    mockReport.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 404 }));
    await flushUsage(T);
    await flushUsage(T + MIN_GAP_MS);
    expect(mockReport).toHaveBeenCalledTimes(1);
  });

  it('never mixes two users', async () => {
    await setUsageUser('u1');
    countUse('home');
    await setUsageUser('u2');
    countUse('roam');
    await flushUsage(T);
    expect(mockReport).toHaveBeenCalledWith({ roam: 1 });
    expect(mockSaved.get('usage:u1')).toEqual({ home: 1 });
  });
});
