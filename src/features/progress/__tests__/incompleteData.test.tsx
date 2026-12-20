import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { TodayGoalsCard } from '@/src/features/goals/ui/TodayGoalsCard';
import { ProfileScreen } from '@/src/features/profile/ProfileScreen';
import { localDateKey } from '@/src/lib/api/workoutSessions';
import { cacheClear, cacheGetStale, cacheKeys, cacheSet, cacheTTL } from '@/src/lib/cache';

// Sentry FITNYX-MOBILE-1D (Home) and 1E (Profile): an OK answer without the
// fields the screens read. The real hooks run here; only the request is faked.
const mockFetch = jest.fn();
jest.mock('@/src/lib/api', () => ({ ...jest.requireActual('@/src/lib/api'), fetchWithAuth: (path: string) => mockFetch(path) }));
jest.mock('expo-router', () => {
  const { useEffect } = require('react');
  return { useRouter: () => ({ push: jest.fn() }), useIsFocused: () => true, useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));
jest.mock('@/src/providers/AuthProvider', () => {
  const value = { user: { id: 'u1' }, avatarUrl: null, userProfile: { first_name: 'Asha', last_name: 'Rao', username: 'asha', bio: '' } };
  return { useAuth: () => value };
});
jest.mock('@/src/providers/WorkoutOverlayProvider', () => ({ useOverlayInset: () => 0 }));
jest.mock('@/src/hooks/useServerBack', () => ({ useServerBack: () => undefined }));
jest.mock('@/src/hooks/useRetentionMetrics', () => ({ useRetentionMetrics: () => ({ loading: false, level: 1, xp: 0, nextLevelXp: 100, levelProgress: 0, sessions: [], refresh: jest.fn() }) }));
jest.mock('@/src/features/roam/useRoamActivities', () => ({ useRoamActivities: () => ({ data: { data: [] }, refresh: jest.fn() }) }));
jest.mock('@/src/features/friends/data', () => ({ useFriends: () => ({ data: null }) }));
jest.mock('@/src/lib/health', () => ({ readHealthToday: jest.fn().mockResolvedValue({ steps: null, activeKcal: null }), readPhoneStepsToday: jest.fn().mockResolvedValue(null) }));

const today = localDateKey(new Date());
const dailyKey = cacheKeys.progressDaily('u1', today, today);
const summaryKey = cacheKeys.progressSummary('u1');
const goals = { daily_distance_m: 5000, daily_burn_kcal: null, daily_steps: null, diet_kcal: null, diet_protein_g: null, weight_kg: 70 };
const goodDaily = { from: today, to: today, days: [{ date: today, workouts: 0, workout_sec: 0, volume_kg: 0, sets: 0, roams: 1, roam_sec: 1500, distance_m: 5200 }] };
const goodSummary = {
  streak: { current_weeks: 3, best_weeks: 5, this_week: true },
  lifetime: { workouts: 32, volume_kg: 43619, roams: 10, distance_m: 38206 },
  records: { lifts: [], efforts: [], longest_roam: null, most_climb: null },
};

const clients: QueryClient[] = [];
afterEach(() => { clients.splice(0).forEach((q) => q.clear()); });
beforeEach(async () => { await cacheClear(); mockFetch.mockReset(); });

const answer = (progress: unknown) => mockFetch.mockImplementation(async (path: string) => {
  if (path.startsWith('/goals')) return goals;
  if (path.startsWith('/progress')) {
    if (progress instanceof Error) throw progress;
    return progress;
  }
  return null;
});
const askedProgress = () => mockFetch.mock.calls.some(([path]) => path.startsWith('/progress'));

async function show(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  clients.push(client);
  const view = render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  await waitFor(() => expect(askedProgress()).toBe(true));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  return view;
}

describe.each([['an empty object', {}], ['a web page', '<html>Sign in to Wi-Fi</html>'], ['null', null]])('when the server answers with %s', (_name, bad) => {
  it('Home keeps working and does not save it', async () => {
    answer(bad);
    const view = await show(<TodayGoalsCard />);
    expect(view.getByLabelText('Distance: 0 km of 5 km')).toBeOnTheScreen();
    expect(await cacheGetStale(dailyKey)).toBeNull();
  });

  it('Home keeps the last good numbers', async () => {
    await cacheSet(dailyKey, goodDaily, cacheTTL.SHORT);
    answer(bad);
    const view = await show(<TodayGoalsCard />);
    expect(view.getByLabelText('Distance: 5.2 km of 5 km, goal reached')).toBeOnTheScreen();
    expect(await cacheGetStale(dailyKey)).toEqual(goodDaily);
  });

  it('Profile keeps working and keeps the last good totals', async () => {
    await cacheSet(summaryKey, goodSummary, cacheTTL.LONG);
    answer(bad);
    const view = await show(<ProfileScreen />);
    expect(view.getByTestId('profile-stat-0')).toHaveTextContent('32');
    expect(await cacheGetStale(summaryKey)).toEqual(goodSummary);
  });
});

describe('when an incomplete copy is already saved on the phone', () => {
  it('Home ignores it while offline', async () => {
    await cacheSet(dailyKey, {}, cacheTTL.SHORT);
    answer(new Error('offline'));
    const view = await show(<TodayGoalsCard />);
    expect(view.getByLabelText('Distance: 0 km of 5 km')).toBeOnTheScreen();
  });

  it('Profile ignores it while offline', async () => {
    await cacheSet(summaryKey, {}, cacheTTL.LONG);
    answer(new Error('offline'));
    const view = await show(<ProfileScreen />);
    expect(view.getByText('@asha')).toBeOnTheScreen();
  });

  it('Profile replaces it with the next good answer', async () => {
    await cacheSet(summaryKey, {}, cacheTTL.LONG);
    answer(goodSummary);
    const view = await show(<ProfileScreen />);
    expect(view.getByTestId('profile-stat-0')).toHaveTextContent('32');
  });
});
