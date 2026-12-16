import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

const mockGet = jest.fn();
const mockRead = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = require('react');
  return {
    useRouter: () => ({ push: mockPush, canGoBack: () => true, back: jest.fn() }),
    usePathname: () => '/notifications',
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));
jest.mock('@/src/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
jest.mock('@/src/providers/WorkoutOverlayProvider', () => ({ useWorkoutOverlayInset: () => 0 }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/src/lib/cache', () => ({
  cacheKeys: { notifications: (id: string) => `n:${id}` },
  cacheTTL: { SHORT: 60000 },
  cacheGetStale: () => Promise.resolve(null),
  cacheSet: () => Promise.resolve(),
}));
const mockDelete = jest.fn();
const mockSet = jest.fn();
const mockClear = jest.fn();
const mockToast = jest.fn();
jest.mock('@/src/features/workouts/ui/Toast', () => ({ useToast: () => mockToast }));
jest.mock('@/src/lib/haptics', () => ({ haptic: { light: jest.fn(), medium: jest.fn() } }));
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => ({
  __esModule: true, default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/src/lib/api/notifications', () => ({
  getNotifications: (cursor: string | null) => mockGet(cursor),
  markNotificationsRead: () => mockRead(),
  setNotificationRead: (id: string, read: boolean) => mockSet(id, read),
  deleteNotification: (id: string) => mockDelete(id),
  clearReadNotifications: () => mockClear(),
}));

import { NotificationsScreen } from '../NotificationsScreen';
import { NotificationBell } from '../ui/NotificationBell';

const actor = { id: 'a', username: 'kapil', name: 'Kapil', avatar_url: '' };
const arena = { id: '1', kind: 'overtaken', actor, data: { board: 'grit' }, created_at: new Date().toISOString(), read: false };
const invite = { ...arena, id: '2', kind: 'friend_request', read: true };
const inbox = { notifications: [arena, invite], unread_count: 1 };

beforeEach(() => {
  jest.clearAllMocks();
  mockGet.mockReset().mockResolvedValue(inbox);
  for (const mock of [mockDelete, mockRead, mockClear, mockSet]) mock.mockReset().mockResolvedValue(undefined);
});

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  render(<QueryClientProvider client={client}><NotificationBell /><NotificationsScreen /></QueryClientProvider>);
}

const press = (id: string) => fireEvent.press(screen.getByTestId(id));
const select = (text: string) => fireEvent.press(screen.getByText(text));

it('keeps unseen items unread until opened and updates the Home bell', async () => {
  mount();
  await screen.findByTestId('notice-1');
  expect(screen.getByLabelText('Notifications, 1 new')).toBeOnTheScreen();
  expect(mockRead).not.toHaveBeenCalled();
  expect(mockSet).not.toHaveBeenCalled();
  press('notice-1');
  expect(mockPush).toHaveBeenCalledWith('/arena?board=grit');
  await waitFor(() => expect(mockSet).toHaveBeenCalledWith('1', true));
  await waitFor(() => expect(screen.getByTestId('home-notifications')).toHaveProp('accessibilityLabel', 'Notifications'));
});

it('filters invites and marks a single item unread without opening it', async () => {
  mount();
  await screen.findByTestId('notice-1');
  press('notifications-invites');
  expect(screen.queryByTestId('notice-1')).toBeNull();
  press('notice-menu-2');
  select('Mark as unread');
  await waitFor(() => expect(mockSet).toHaveBeenCalledWith('2', false));
  expect(await screen.findByLabelText('Notifications, 2 new')).toBeOnTheScreen();
  press('notifications-unread');
  expect(screen.getByTestId('notice-2')).toBeOnTheScreen();
  expect(mockPush).not.toHaveBeenCalled();
});

it('requires confirmation and restores the item and count after a failed delete', async () => {
  let reject!: (reason: Error) => void;
  mockDelete.mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  mount();
  await screen.findByTestId('notice-menu-1');
  const ask = () => { press('notice-menu-1'); select('Delete notification'); };
  ask();
  select('Cancel');
  expect(mockDelete).not.toHaveBeenCalled();
  ask();
  select('Delete');
  await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('1'));
  await waitFor(() => expect(screen.queryByTestId('notice-1')).toBeNull());
  expect(screen.getByTestId('home-notifications')).toHaveProp('accessibilityLabel', 'Notifications');
  reject(new Error('offline'));
  expect(await screen.findByTestId('notice-1')).toBeOnTheScreen();
  expect(screen.getByLabelText('Notifications, 1 new')).toBeOnTheScreen();
  expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('delete'), 'error');
  ask();
  select('Delete');
  await waitFor(() => expect(mockToast).toHaveBeenCalledWith('Notification deleted', 'success'));
  expect(screen.queryByTestId('notice-1')).toBeNull();
  expect(screen.getByTestId('notice-2')).toBeOnTheScreen();
});

it('clears only read notifications and offers mark all read for the rest', async () => {
  mount();
  await screen.findByTestId('notice-2');
  mockGet.mockResolvedValueOnce({ notifications: [arena], unread_count: 1 });
  press('manage-notifications');
  select('Clear read notifications');
  expect(mockClear).not.toHaveBeenCalled();
  select('Delete all read notifications');
  await waitFor(() => expect(mockClear).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByTestId('notice-2')).toBeNull());
  mockGet.mockResolvedValue({ notifications: [{ ...arena, read: true }], unread_count: 0 });
  press('notifications-unread');
  press('notifications-read-all');
  expect(await screen.findByText('You’re all caught up')).toBeOnTheScreen();
  expect(mockRead).toHaveBeenCalledTimes(1);
});

it('retries and loads an older page using its cursor', async () => {
  mockGet.mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ notifications: [arena], unread_count: 1, next_cursor: 'older' })
    .mockResolvedValue({ notifications: [invite], unread_count: 1 });
  mount();
  fireEvent.press(await screen.findByText('Try again'));
  fireEvent.press(await screen.findByTestId('notifications-more'));
  await screen.findByTestId('notice-2');
  expect(mockGet).toHaveBeenLastCalledWith('older');
  expect(screen.getByTestId('notice-1')).toBeOnTheScreen();
});

it('offers to find friends when the inbox is empty', async () => {
  mockGet.mockResolvedValue({ unread_count: 0, notifications: [] });
  mount();
  fireEvent.press(await screen.findByText('Find friends'));
  expect(mockPush).toHaveBeenCalledWith('/friends?tab=find');
  expect(mockRead).not.toHaveBeenCalled();
});

it('opens a notification quietly when it can’t be marked read (offline)', async () => {
  mockSet.mockRejectedValue(new Error('offline'));
  mount();
  fireEvent.press(await screen.findByTestId('notice-1'));
  expect(mockPush).toHaveBeenCalledWith('/arena?board=grit');
  await waitFor(() => expect(mockSet).toHaveBeenCalledTimes(1));
  expect(await screen.findByLabelText('Notifications, 1 new')).toBeOnTheScreen();
  expect(mockToast).not.toHaveBeenCalled();
  press('notice-menu-1');
  select('Mark as read');
  await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('update'), 'error'));
});

it('reads the list again when a change interrupted a refresh', async () => {
  mount();
  await screen.findByTestId('notice-1');
  const fresh = { notifications: [{ ...arena, id: '3' }, invite], unread_count: 1 };
  mockGet.mockReset().mockImplementationOnce(() => new Promise(() => undefined)).mockResolvedValue(fresh);
  act(() => { screen.getByTestId('notifications-list').props.refreshControl.props.onRefresh(); });
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
  press('notice-menu-1');
  select('Delete notification');
  select('Delete');
  expect(await screen.findByTestId('notice-3')).toBeOnTheScreen();
});
