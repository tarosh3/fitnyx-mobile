import type { User } from '@supabase/supabase-js';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

const mockReplace = jest.fn();
const mockDismissAll = jest.fn();
let mockParams: Record<string, string> = {};
let mockFeed = { on: true, unseen: 2 };

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, canDismiss: () => true, dismissAll: mockDismissAll }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));
jest.mock('@/src/lib/haptics', () => ({ haptic: { selection: jest.fn() } }));
jest.mock('@/src/components/ui/ScreenEdgeFade', () => ({ ScreenEdgeFade: () => null }));
jest.mock('@/src/features/notifications/ui/NotificationBell', () => ({ NotificationBell: () => null }));
jest.mock('@/src/features/feed/data', () => ({ useHomeFeed: () => mockFeed }));
jest.mock('@/src/features/feed/FeedPage', () => ({ FeedPage: () => require('react').createElement(require('react-native').View, { testID: 'feed-page' }) }));
jest.mock('../MobileHome', () => ({ MobileHome: () => require('react').createElement(require('react-native').View, { testID: 'today-page' }) }));

import { HomeScreen } from '../HomeScreen';
import { handleHomeBack, reselectHome } from '../homeTabs';

const user = { id: 'u1', user_metadata: { first_name: 'Sam' } } as unknown as User;
const selected = (tab: string) => screen.getByTestId(`home-tab-${tab}`).props.accessibilityState?.selected;

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockFeed = { on: true, unseen: 2 };
});

describe('Home tabs', () => {
  it('opens on Today with the new-post count on Feed, and builds the feed only when opened', () => {
    render(<HomeScreen user={user} />);
    expect(selected('today')).toBe(true);
    expect(screen.getByLabelText('Feed, 2 new posts')).toBeOnTheScreen();
    expect(screen.queryByTestId('feed-page')).toBeNull();
    fireEvent.press(screen.getByTestId('home-tab-feed'));
    expect(selected('feed')).toBe(true);
    expect(screen.getByTestId('feed-page')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-feed-new')).toBeNull();
  });

  it('follows a swipe', () => {
    render(<HomeScreen user={user} />);
    const pager = screen.getByTestId('home-pager');
    fireEvent(pager, 'scrollBeginDrag');
    fireEvent(pager, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: 750, y: 0 } } });
    expect(selected('feed')).toBe(true);
  });

  it('goes from Feed to Today on back and on a second tap of the dock’s Home', () => {
    render(<HomeScreen user={user} />);
    expect(handleHomeBack()).toBe(false);
    fireEvent.press(screen.getByTestId('home-tab-feed'));
    let handled = false;
    act(() => { handled = handleHomeBack(); });
    expect(handled).toBe(true);
    expect(selected('today')).toBe(true);
    fireEvent.press(screen.getByTestId('home-tab-feed'));
    act(() => reselectHome());
    expect(selected('today')).toBe(true);
  });

  it('opens the feed from /?tab=feed', () => {
    mockParams = { tab: 'feed' };
    render(<HomeScreen user={user} />);
    expect(selected('feed')).toBe(true);
    expect(screen.getByTestId('feed-page')).toBeOnTheScreen();
  });

  it('has only Today while the feed is switched off', () => {
    mockFeed = { on: false, unseen: 0 };
    mockParams = { tab: 'feed' };
    render(<HomeScreen user={user} />);
    expect(screen.queryByTestId('home-tab-feed')).toBeNull();
    expect(screen.getByTestId('today-page')).toBeOnTheScreen();
  });

  it('opens the profile tab, resetting the stack like the dock', () => {
    render(<HomeScreen user={user} />);
    fireEvent.press(screen.getByTestId('home-profile'));
    expect(mockDismissAll).toHaveBeenCalledTimes(1);
    expect(mockReplace).toHaveBeenLastCalledWith('/me');
  });
});
