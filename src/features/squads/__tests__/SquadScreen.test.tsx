import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockApi = {
  getSquad: jest.fn(), createSquad: jest.fn(), updateSquad: jest.fn(), inviteToSquad: jest.fn(), cancelSquadInvite: jest.fn(),
  acceptSquad: jest.fn(), declineSquad: jest.fn(), leaveSquad: jest.fn(), removeFromSquad: jest.fn(), nudgeInSquad: jest.fn(),
};
const mockPush = jest.fn();
const mockToast = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = require('react');
  return {
    useRouter: () => ({ push: mockPush, canGoBack: () => true, back: jest.fn() }),
    usePathname: () => '/squads',
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));
jest.mock('@/src/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
jest.mock('@/src/providers/WorkoutOverlayProvider', () => ({ useOverlayInset: () => 0 }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/src/features/appConfig/store', () => ({ useFeatureFlag: (_n: string, d: boolean) => d }));
jest.mock('@/src/features/workouts/ui/Toast', () => ({ useToast: () => mockToast }));
jest.mock('@/src/lib/haptics', () => ({ haptic: { light: jest.fn(), selection: jest.fn() } }));
jest.mock('@/src/lib/network', () => ({ isDefinitelyOffline: () => Promise.resolve(false) }));
jest.mock('@/src/lib/cache', () => ({
  cacheKeys: { squad: (id: string) => `squad:${id}`, friends: (id: string) => `friends:${id}` },
  cacheTTL: { SHORT: 1, LONG: 1 },
  cacheGetStale: () => Promise.resolve(null),
  cacheSet: () => Promise.resolve(),
}));
jest.mock('@/src/features/friends/data', () => ({
  useFriends: () => ({ loading: false, data: { friends: ['anya', 'raj', 'kim', 'lee', 'tom'].map((id) => ({ id, username: id, name: null, avatar_url: '' })), incoming_count: 0 } }),
}));
jest.mock('@/src/lib/api/squads', () => new Proxy({}, { get: (_t, k: string) => (...a: unknown[]) => mockApi[k as keyof typeof mockApi](...a) }));

import { SquadScreen } from '../SquadScreen';

const user = (id: string, name: string | null = null) => ({ id, username: id, name, avatar_url: '' });
const m = (id: string, over = {}) => ({ user: user(id), me: id === 'me', captain: id === 'me', days: [], done: false, counts: true, nudged: false, ...over });
const squad = (over = {}) => ({
  id: 's1', name: 'Morning Crew', goal_days: 3, week: '2099-01-05', members: [m('me'), m('anya')], pending: [], max_members: 5,
  hit: false, streak: 2, best: 4, recent_weeks: [{ week: '2098-12-29', result: 'hit' }], ...over,
});
const answer = (s: unknown, invites: unknown[] = []) => ({ squad: s, invites });

beforeEach(() => {
  Object.values(mockApi).forEach((f) => f.mockReset());
  mockToast.mockReset();
  mockApi.getSquad.mockResolvedValue(answer(null));
});

it('makes a squad with a goal and friends, at most four', async () => {
  mockApi.createSquad.mockResolvedValue(answer(squad()));
  render(<SquadScreen />);
  fireEvent.press(await screen.findByTestId('squad-create'));
  fireEvent.press(screen.getByTestId('squad-submit'));
  expect(await screen.findByTestId('squad-sheet-error')).toHaveTextContent('Give your squad a name.');
  expect(mockApi.createSquad).not.toHaveBeenCalled();

  fireEvent.changeText(screen.getByTestId('squad-name'), 'Morning Crew');
  fireEvent.press(screen.getByTestId('squad-goal-4'));
  ['anya', 'raj', 'kim', 'lee', 'tom'].forEach((id) => fireEvent.press(screen.getByTestId(`squad-pick-${id}`)));
  fireEvent.press(screen.getByTestId('squad-submit'));
  await waitFor(() => expect(mockApi.createSquad).toHaveBeenCalledWith('Morning Crew', 4, ['anya', 'raj', 'kim', 'lee']));
  expect(await screen.findByTestId('squad-hero')).toBeOnTheScreen();
});

it('shows a failure inside the sheet and keeps what was typed', async () => {
  mockApi.createSquad.mockRejectedValue({ status: 409, code: 'IN_SQUAD' });
  render(<SquadScreen />);
  fireEvent.press(await screen.findByTestId('squad-create'));
  fireEvent.changeText(screen.getByTestId('squad-name'), 'Crew');
  fireEvent.press(screen.getByTestId('squad-submit'));
  expect(await screen.findByTestId('squad-sheet-error')).toHaveTextContent(/already in a squad/);
  expect(screen.getByTestId('squad-name').props.value).toBe('Crew');
  expect(mockToast).not.toHaveBeenCalled();
});

it('joins from an invitation', async () => {
  mockApi.getSquad.mockResolvedValue(answer(null, [{ squad_id: 's1', name: 'Morning Crew', goal_days: 3, from: user('anya', 'Anya') }]));
  mockApi.acceptSquad.mockResolvedValue(answer(squad()));
  render(<SquadScreen />);
  fireEvent.press(await screen.findByTestId('squad-accept'));
  await waitFor(() => expect(mockApi.acceptSquad).toHaveBeenCalledWith('s1'));
  expect(await screen.findByTestId('squad-hero')).toBeOnTheScreen();
});

it('nudges once, and the button then rests', async () => {
  mockApi.getSquad.mockResolvedValue(answer(squad()));
  mockApi.nudgeInSquad.mockResolvedValue(answer(squad({ members: [m('me'), m('anya', { nudged: true })] })));
  render(<SquadScreen />);
  expect(await screen.findByText('2 full weeks in a row')).toBeOnTheScreen();
  expect(screen.queryByTestId('squad-nudge-me')).not.toBeOnTheScreen();
  fireEvent.press(screen.getByTestId('squad-nudge-anya'));
  await waitFor(() => expect(screen.getByText('Nudged')).toBeOnTheScreen());
  fireEvent.press(screen.getByTestId('squad-nudge-anya'));
  expect(mockApi.nudgeInSquad).toHaveBeenCalledTimes(1);
});

it('asks before leaving; only a captain can edit or remove', async () => {
  mockApi.getSquad.mockResolvedValue(answer(squad({ members: [m('anya', { captain: true }), m('me', { captain: false })] })));
  mockApi.leaveSquad.mockResolvedValue(answer(null));
  render(<SquadScreen />);
  fireEvent.press(await screen.findByTestId('squad-more'));
  expect(screen.queryByTestId('squad-edit')).not.toBeOnTheScreen();
  expect(screen.queryByTestId('squad-member-menu-anya')).not.toBeOnTheScreen();
  fireEvent.press(screen.getByTestId('squad-leave'));
  expect(mockApi.leaveSquad).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('squad-confirm'));
  await waitFor(() => expect(mockApi.leaveSquad).toHaveBeenCalled());
  expect(await screen.findByTestId('squad-intro')).toBeOnTheScreen();
});
