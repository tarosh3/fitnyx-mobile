import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockReport = jest.fn();
const mockDaily = jest.fn();
const mockCapture = jest.fn(async () => 'file:///card.png');
const mockShare = jest.fn(async () => undefined);
const mockBack = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, canGoBack: () => true, replace: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => ({ year: '2026' }),
}));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));
jest.mock('@/src/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' }, userProfile: { first_name: 'Tarosh' } }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/src/features/workouts/ui/Toast', () => ({ useToast: () => jest.fn() }));
jest.mock('@/src/features/share/shareImage', () => ({
  captureCard: (...a: unknown[]) => mockCapture(...(a as [])),
  shareCardImage: (...a: unknown[]) => mockShare(...(a as [])),
}));
jest.mock('@/src/features/share/cards/parts', () => ({
  CARD_SIZE: { story: { width: 360, height: 640 } }, SAFE: { story: { top: 50, bottom: 66, side: 26 } }, DISPLAY: 'Anton', Wordmark: () => null,
}));
jest.mock('@/src/lib/cache', () => ({
  cacheKeys: { yearRecap: (u: string, y: number) => `recap:${u}:${y}` },
  cacheTTL: { DAY: 86400000 },
  cacheGetStale: () => Promise.resolve(null),
  cacheSet: () => Promise.resolve(),
}));
jest.mock('@/src/lib/api/reports', () => ({ fetchReportData: (...a: unknown[]) => mockReport(...a) }));
jest.mock('@/src/lib/api/progress', () => ({ fetchProgressDaily: (...a: unknown[]) => mockDaily(...a) }));

import { RecapScreen } from '../RecapScreen';

const set = { exercise_uuid: 'sq', set_index: 0, reps: 5, weight_kg: 100, duration_sec: null, distance_m: null, rest_sec: null, rpe: null, is_warmup: false, is_pr: true };

beforeEach(() => {
  mockReport.mockResolvedValue({
    exercises: { sq: { title: 'Back Squat', tracking_type: 'weight_reps', primary_muscles: ['Quadriceps'] } },
    sessions: [{ id: 'a', name: 'Leg day', date: '2026-03-02', started_at: '2026-03-02T02:00:00Z', duration_sec: 3600, sets: [set] }],
    roams: [],
  });
  mockDaily.mockResolvedValue({ days: [] });
});

it('steps through the year and shares the summary card', async () => {
  render(<RecapScreen />);
  expect(await screen.findByTestId('recap-slide-intro')).toBeOnTheScreen();
  expect(mockReport).toHaveBeenCalledWith('2026-01-01', expect.stringMatching(/^2026-/));
  fireEvent.press(screen.getByTestId('recap-next'));
  expect(screen.getByTestId('recap-slide-training')).toBeOnTheScreen();
  fireEvent.press(screen.getByTestId('recap-next'));
  expect(screen.getByText('Back Squat · 100 kg × 5')).toBeOnTheScreen();
  fireEvent.press(screen.getByTestId('recap-back'));
  expect(screen.getByTestId('recap-slide-training')).toBeOnTheScreen();
  fireEvent.press(screen.getByTestId('recap-next'));
  fireEvent.press(screen.getByTestId('recap-next')); // habits
  fireEvent.press(screen.getByTestId('recap-next')); // summary
  fireEvent.press(screen.getByTestId('recap-share'));
  await waitFor(() => expect(mockShare).toHaveBeenCalledWith('file:///card.png', 'My 2026 in FitNyx'));
});

it('asks for a connection when the year can’t load the first time', async () => {
  mockReport.mockRejectedValue(new Error('Network request failed'));
  render(<RecapScreen />);
  expect(await screen.findByText('Your recap needs a connection the first time.')).toBeOnTheScreen();
  fireEvent.press(screen.getByTestId('recap-close'));
  expect(mockBack).toHaveBeenCalled();
});
