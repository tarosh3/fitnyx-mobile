import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { BlurView } from 'expo-blur';
import { AccessibilityInfo, Keyboard, Platform, type KeyboardEvent, type KeyboardEventName } from 'react-native';

const mockReplace = jest.fn();
const mockDismissAll = jest.fn();
const mockCanDismiss = jest.fn(() => true);
let mockPathname = '/';
let mockParams: { user_id?: string } = {};
let mockUser: { id: string } | null = { id: 'nav-user' };
let mockOnboardingComplete = true;
let mockCoachOpen = false;

jest.mock('expo-router', () => ({
  usePathname: () => mockPathname,
  useGlobalSearchParams: () => mockParams,
  useRouter: () => ({
    replace: mockReplace,
    dismissAll: mockDismissAll,
    canDismiss: mockCanDismiss,
  }),
}));
jest.mock('@/src/providers/AuthProvider', () => ({
  useAuth: () => ({ user: mockUser, onboardingComplete: mockOnboardingComplete, avatarUrl: null, userProfile: { first_name: 'Tarosh', last_name: 'Mathuria', username: 'tarosh3' } }),
}));
jest.mock('@/src/providers/AICoachProvider', () => ({
  useAICoach: () => ({ isOpen: mockCoachOpen }),
}));
jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 48, bottom: 24, left: 0, right: 0 }),
}));
// Keep these navigation tests independent of the native worklet runtime.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: require('react-native').View },
  ReduceMotion: { System: 'system' },
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: (style: () => unknown) => style(),
  withSpring: (value: number) => value,
  withTiming: (value: number) => value,
  withSequence: (...values: unknown[]) => values[values.length - 1],
}));

import { setHomeHandlers } from '@/src/features/dashboard/homeTabs';
import { BottomNav } from '../BottomNav';

describe('BottomNav navigation and visibility', () => {
  const keyboardListeners = new Map<KeyboardEventName, (event: KeyboardEvent) => void>();
  const keyboardSubscriptions: jest.Mock[] = [];

  beforeEach(() => {
    jest.clearAllMocks();
    mockPathname = '/';
    mockParams = {};
    mockUser = { id: 'nav-user' };
    mockOnboardingComplete = true;
    mockCoachOpen = false;
    mockCanDismiss.mockReturnValue(true);
    keyboardListeners.clear();
    keyboardSubscriptions.length = 0;
    jest.spyOn(Keyboard, 'addListener').mockImplementation((event, callback) => {
      keyboardListeners.set(event, callback);
      const remove = jest.fn();
      keyboardSubscriptions.push(remove);
      return { remove } as unknown as ReturnType<typeof Keyboard.addListener>;
    });
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['home', '/', '/workouts/plans/plan-1'],
    ['workouts', '/workouts', '/dashboard'],
    ['roam', '/roam', '/workouts'],
    ['progress', '/dashboard', '/workouts'],
    ['profile', '/me', '/roam'],
    ['profile', '/me', '/settings'],
  ])('opens the %s root after clearing the pushed stack', (tab, destination, current) => {
    mockPathname = current;
    const screen = render(<BottomNav />);

    fireEvent.press(screen.getByTestId(`nav-${tab}`));

    expect(mockDismissAll).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenCalledWith(destination);
    expect(mockDismissAll.mock.invocationCallOrder[0]).toBeLessThan(mockReplace.mock.invocationCallOrder[0]);
  });

  it('keeps Home selected on a friend’s posts, Profile on your own', () => {
    mockPathname = '/feed';
    mockParams = { user_id: 'someone' };
    const screen = render(<BottomNav />);
    expect(screen.getByTestId('nav-home').props.accessibilityState.selected).toBe(true);
    mockParams = { user_id: 'me' };
    screen.rerender(<BottomNav />);
    expect(screen.getByTestId('nav-profile').props.accessibilityState.selected).toBe(true);
  });

  it('navigates without dismissing when there is no pushed stack', () => {
    mockCanDismiss.mockReturnValue(false);
    const screen = render(<BottomNav />);

    fireEvent.press(screen.getByTestId('nav-workouts'));

    expect(mockDismissAll).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/workouts');
  });

  it.each([
    ['home', '/'],
    ['workouts', '/workouts'],
    ['roam', '/roam'],
    ['progress', '/dashboard'],
    ['profile', '/me'],
  ])('does nothing when the selected %s root is tapped again', (tab, current) => {
    mockPathname = current;
    const screen = render(<BottomNav />);

    expect(screen.getByTestId(`nav-${tab}`)).toHaveProp('accessibilityRole', 'tab');
    expect(screen.getByTestId(`nav-${tab}`)).toHaveProp('accessibilityState', expect.objectContaining({ selected: true }));
    fireEvent.press(screen.getByTestId(`nav-${tab}`));

    expect(mockCanDismiss).not.toHaveBeenCalled();
    expect(mockDismissAll).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it.each([
    ['workouts', '/exercises', '/workouts'],
    ['roam', '/roam/heatmap', '/roam'],
    ['home', '/arena', '/'],
    ['profile', '/settings', '/me'],
  ])('selects %s on %s while allowing return to its root', (tab, current, destination) => {
    mockPathname = current;
    const screen = render(<BottomNav />);

    for (const id of ['home', 'workouts', 'roam', 'progress', 'profile']) {
      expect(screen.getByTestId(`nav-${id}`)).toHaveProp('accessibilityState', expect.objectContaining({ selected: id === tab }));
    }
    fireEvent.press(screen.getByTestId(`nav-${tab}`));

    expect(mockReplace).toHaveBeenCalledWith(destination);
  });

  it('gives Profile the same labeled custom-icon treatment as the other tabs', () => {
    const screen = render(<BottomNav />);

    expect(screen.getByTestId('nav-profile')).toHaveProp('accessibilityLabel', 'Profile');
    expect(screen.queryByText('TM', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('Profile', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('Settings', { includeHiddenElements: true })).toBeNull();
  });

  it('keeps the accessibility order aligned with the five visible slots', () => {
    const screen = render(<BottomNav />);
    expect(screen.getAllByTestId(/^nav-(home|workouts|coach|roam|progress|profile)$/).map((item) => item.props.testID))
      .toEqual(['nav-home', 'nav-workouts', 'nav-roam', 'nav-progress', 'nav-profile']);
  });

  it('has no Filo button: the chat opens from Home', () => {
    const screen = render(<BottomNav />);

    expect(screen.queryByTestId('nav-coach')).toBeNull();
    expect(screen.queryByText('Coach', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('Roam', { includeHiddenElements: true })).toBeTruthy();
  });

  it('hides the dock until onboarding is complete', () => {
    mockOnboardingComplete = false;
    const screen = render(<BottomNav />);

    expect(screen.queryByTestId('bottom-nav')).toBeNull();
  });

  it('hides behind Coach and restores the selected destination when Coach closes', () => {
    mockPathname = '/workouts';
    const screen = render(<BottomNav />);
    mockCoachOpen = true;
    screen.rerender(<BottomNav />);
    expect(screen.queryByTestId('bottom-nav')).toBeNull();

    mockCoachOpen = false;
    screen.rerender(<BottomNav />);
    expect(screen.getByTestId('nav-workouts')).toHaveProp('accessibilityState', { selected: true });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('skips the Android blur layers on the Feed tab and author lists only', () => {
    const os = Platform.OS;
    let unregister = () => {};
    try {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
      const screen = render(<BottomNav />);
      const layers = () => screen.UNSAFE_queryAllByType(BlurView).length;
      expect(layers()).toBeGreaterThan(0);
      act(() => { unregister = setHomeHandlers({ tab: 'feed', back: () => true, reselect: jest.fn() }); });
      expect(layers()).toBe(0);
      act(() => unregister());
      expect(layers()).toBeGreaterThan(0);
      mockPathname = '/feed';
      screen.rerender(<BottomNav />);
      expect(layers()).toBe(0);
    } finally {
      unregister();
      Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
    }
  });

  it('uses a solid dock when Reduce Transparency is enabled', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(true);
    const screen = render(<BottomNav />);

    // Compare the count, not the array: a failed toHaveLength pretty-prints the
    // fibers (~1 s each), which used up waitFor's budget on the slower CI runner.
    await waitFor(() => expect(screen.UNSAFE_queryAllByType(BlurView).length).toBe(0));
    expect(screen.getByTestId('bottom-nav')).toBeTruthy();
    fireEvent.press(screen.getByTestId('nav-workouts'));
    expect(mockReplace).toHaveBeenCalledWith('/workouts');
  });

  it('hides the dock when signed out', () => {
    mockUser = null;
    const screen = render(<BottomNav />);

    expect(screen.queryByTestId('bottom-nav')).toBeNull();
    expect(screen.queryByTestId('nav-roam')).toBeNull();
  });

  it.each([
    '/onboarding',
    '/login',
    '/signup',
    '/update-password',
    '/pro',
    '/profile',
    '/fitness-profile',
    '/water',
    '/reminders',
    '/settings/coach-memory',
    '/dashboard/stats',
    '/workouts/routine/edit',
    '/workouts/routine/r-1',
    '/workouts/summary/session-1',
    '/workouts/history/session-1',
    '/workouts/exercise/ex-1',
    '/workouts/programs/plan-1',
    '/workouts/session/session-1',
    '/roam/record',
    '/roam/activity-1',
    '/roam/activity-1/',
    '/privacy-policy',
    '/terms-of-service',
    '/delete-account',
    '/email-verified',
    '/verification-failed',
    '/invite',
    '/access-expired',
    '/trophies',
  ])('keeps the dock hidden on full-screen route %s', (current) => {
    mockPathname = current;
    const screen = render(<BottomNav />);

    expect(screen.queryByTestId('bottom-nav')).toBeNull();
  });

  it('hides while the keyboard is open, restores afterward, and cleans up subscriptions', () => {
    const screen = render(<BottomNav />);
    const show = keyboardListeners.get('keyboardWillShow') ?? keyboardListeners.get('keyboardDidShow');
    const hide = keyboardListeners.get('keyboardWillHide') ?? keyboardListeners.get('keyboardDidHide');

    expect(show).toBeDefined();
    expect(hide).toBeDefined();
    expect(screen.getByTestId('bottom-nav')).toBeTruthy();
    act(() => show!({} as KeyboardEvent));
    expect(screen.queryByTestId('bottom-nav')).toBeNull();
    act(() => hide!({} as KeyboardEvent));
    expect(screen.getByTestId('bottom-nav')).toBeTruthy();

    screen.unmount();
    for (const remove of keyboardSubscriptions) expect(remove).toHaveBeenCalledTimes(1);
  });

  it('stays hidden if mounted while the keyboard is already open', () => {
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    const screen = render(<BottomNav />);

    expect(screen.queryByTestId('bottom-nav')).toBeNull();
  });
});
