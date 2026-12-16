import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { AppState } from 'react-native';

import type { Post } from '@/src/lib/api/posts';

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
const mockReplace = jest.fn();
const mockRouter = { push: mockPush, back: mockBack, canGoBack: () => true, canDismiss: () => true, dismissAll: jest.fn(), replace: mockReplace };
// The same object every time, like the real provider: a new one per render reloads for ever.
const mockAuth = { user: { id: 'me' }, userProfile: { username: 'tarosh', first_name: 'Tarosh', avatar_url: '' } };
let mockQueue: unknown[] = [];
let mockSaved: Record<string, unknown> = {};
let mockHistoryState: Record<string, unknown> | null = null;
const mockHistory = [{ id: 's7', plan_name: 'Push day', workout_date: '2026-12-08', started_at: '2026-12-08T07:00:00Z', completed_at: '2026-12-08T08:00:00Z', exercise_count: 5, total_sets: 16, exercises: [] }];
const mockApi = {
  createPost: jest.fn(),
  getFeed: jest.fn(),
  getUserPosts: jest.fn(),
  getPost: jest.fn(),
  getComments: jest.fn(),
  addComment: jest.fn(),
  setPostProps: jest.fn(),
  deletePost: jest.fn(),
  reportContent: jest.fn(),
  getFriends: jest.fn(),
};

jest.mock('expo-router', () => {
  const { useEffect } = require('react');
  return {
    useRouter: () => mockRouter,
    usePathname: () => '/feed',
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
  };
});
jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));
jest.mock('@/src/providers/AuthProvider', () => ({
  useAuth: () => mockAuth,
}));
jest.mock('@/src/providers/WorkoutOverlayProvider', () => ({ useWorkoutOverlayInset: () => 0 }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/src/lib/haptics', () => ({ haptic: { light: jest.fn(), medium: jest.fn(), success: jest.fn() } }));
jest.mock('@/src/features/workouts/ui/Toast', () => ({ useToast: () => jest.fn(), useToastLift: jest.fn() }));
jest.mock('@/src/lib/offline/syncEngine', () => ({ onOfflineSync: () => () => undefined }));
jest.mock('@/src/lib/cache/indexeddb', () => ({
  getOfflineQueue: async () => mockQueue,
  addToOfflineQueue: jest.fn(async () => undefined),
  updateOfflineQueue: jest.fn(async () => undefined),
}));
jest.mock('@/src/lib/cache', () => ({
  cacheKeys: new Proxy({}, { get: (_t, name) => (...a: string[]) => `${String(name)}:${a.join(':')}` }),
  cacheTTL: { LONG: 1800000 },
  cacheGetStale: (key: string) => Promise.resolve(mockSaved[key] ?? null),
  cacheGet: () => Promise.resolve(null),
  cacheSet: () => Promise.resolve(),
}));
jest.mock('@/src/lib/api', () => ({ isAuthError: () => false }));
jest.mock('@/src/features/workouts/hooks', () => ({ ...jest.requireActual('@/src/features/workouts/hooks'), useWorkoutHistory: () => mockHistoryState ?? { data: mockHistory, loading: false } }));
jest.mock('@/src/features/roam/useRoamActivities', () => ({ useRoamActivities: () => ({ data: { data: [] }, loading: false }) }));
jest.mock('@/src/features/feed/flag', () => ({ useSocialFeed: () => true }));
jest.mock('@/src/lib/api/friends', () => ({ getFriends: () => mockApi.getFriends() }));
jest.mock('@/src/lib/api/posts', () => new Proxy({}, { get: (_t, name) => (...a: unknown[]) => (mockApi as Record<string, jest.Mock>)[String(name)]?.(...a) }));

import { useHomeFeed } from '../data';
import { FeedPage } from '../FeedPage';
import { FeedScreen } from '../FeedScreen';
import { setLiveOwner } from '../live';
import { PostScreen } from '../PostScreen';

const author = { id: 'u2', username: 'asha', name: 'Asha Rao', avatar_url: '' };
const post = (over: Partial<Post> = {}): Post => ({
  id: 'p1', kind: 'workout', author, mine: false, source_id: 's1', title: null, caption: 'Squats felt light', visibility: 'friends', show_map: true,
  pr_count: 2, props_count: 1, comment_count: 0, gave_props: false, created_at: new Date().toISOString(),
  workout: { name: 'Leg day', started_at: new Date().toISOString(), duration_sec: 3600, volume_kg: 5400, sets: 18, exercise_count: 6, grit: 80,
    top: [{ name: 'Back Squat', tracking_type: 'weight_reps', sets: 4, best_weight_kg: 100, best_reps: 6, best_assist_kg: null, best_duration_sec: null, best_distance_m: null }] },
  preview_comments: [],
  ...over,
});

const FriendsFeed = () => <FeedPage feed={useHomeFeed()} active />;

beforeEach(() => {
  setLiveOwner('nobody'); // forget the last test's posts
  mockParams = {};
  mockQueue = [];
  mockSaved = {};
  mockHistoryState = null;
  Object.values(mockApi).forEach((f) => f.mockReset());
  mockPush.mockReset();
});

describe('Feed', () => {
  it('shows friends’ posts, gives props, and opens a post', async () => {
    mockApi.getFeed.mockResolvedValue({ data: [post()], next_cursor: null });
    mockApi.setPostProps.mockResolvedValue({ gave_props: true, props_count: 2 });
    render(<FriendsFeed />);
    expect(await screen.findByText('Leg day')).toBeOnTheScreen();
    expect(screen.getByText('2 new PRs')).toBeOnTheScreen();
    expect(screen.getByText('100 kg × 6')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('post-props-p1'));
    await waitFor(() => expect(mockApi.setPostProps).toHaveBeenCalledWith('p1', true));
    expect(await screen.findByText('2 Props')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('post-comment-p1'));
    expect(mockPush).toHaveBeenCalledWith('/post/p1?comment=1');
  });

  it('previews only the newest comment and links to the complete discussion', async () => {
    const comments = ['Earlier reply', 'Latest reply'].map((body, i) => ({
      id: String(i), body, post_id: 'p1', author, created_at: new Date().toISOString(),
    }));
    mockApi.getFeed.mockResolvedValue({ data: [post({ comment_count: 8, preview_comments: comments })], next_cursor: null });
    render(<FriendsFeed />);
    const latest = await screen.findByText(/Latest reply/);
    expect(screen.queryByText(/Earlier reply/)).toBeNull();
    expect(screen.getByText('8 Comments')).toBeOnTheScreen();
    fireEvent.press(latest);
    expect(mockPush).toHaveBeenCalledWith('/post/p1');
  });

  it('opens an older saved workout when only its first exercise is available', async () => {
    mockApi.getFeed.mockResolvedValue({ data: [post()], next_cursor: null });
    render(<FriendsFeed />);
    fireEvent.press(await screen.findByTestId('post-lifts-p1'));
    expect(mockPush).toHaveBeenCalledWith('/post/p1');
  });

  it('sends a user without friends to Find friends', async () => {
    mockApi.getFeed.mockResolvedValue({ data: [], next_cursor: null });
    mockApi.getFriends.mockResolvedValue({ friends: [], incoming_count: 0 });
    render(<FriendsFeed />);
    await screen.findByText('Better with friends');
    fireEvent.press(screen.getByTestId('feed-friends'));
    expect(mockPush).toHaveBeenCalledWith('/friends?tab=find');
  });

  it('lists your own posts with ?user_id=me', async () => {
    mockParams = { user_id: 'me' };
    mockApi.getUserPosts.mockResolvedValue({ data: [post({ mine: true, author: { ...author, id: 'me' } })], next_cursor: null });
    render(<FeedScreen />);
    expect(await screen.findByText('Your posts')).toBeOnTheScreen();
    expect(mockApi.getUserPosts).toHaveBeenCalledWith('me', null);
    expect(screen.getByText('You')).toBeOnTheScreen();
  });

  it('reports a post from its menu and hides it', async () => {
    mockApi.getFeed.mockResolvedValue({ data: [post()], next_cursor: null });
    mockApi.reportContent.mockResolvedValue(undefined);
    render(<FriendsFeed />);
    fireEvent.press(await screen.findByTestId('post-menu-p1'));
    fireEvent.press(screen.getByTestId('post-menu-report'));
    fireEvent.press(screen.getByTestId('post-report-spam'));
    await waitFor(() => expect(mockApi.reportContent).toHaveBeenCalledWith({ post_id: 'p1', comment_id: undefined, reason: 'spam' }));
    expect(await screen.findByText('Thanks for telling us')).toBeOnTheScreen();
    expect(screen.queryByTestId('post-p1')).not.toBeOnTheScreen();
  });

  it('shares a workout from the feed, without leaving it', async () => {
    mockApi.getFeed.mockResolvedValue({ data: [post()], next_cursor: null });
    mockApi.createPost.mockResolvedValue(post({ id: 'p7', mine: true }));
    render(<FriendsFeed />);
    fireEvent.press(await screen.findByTestId('feed-share'));
    fireEvent.press(await screen.findByTestId('share-pick-s7'));
    fireEvent.changeText(screen.getByTestId('share-caption'), 'New bench best');
    fireEvent.press(screen.getByTestId('share-post'));
    await waitFor(() => expect(mockApi.createPost).toHaveBeenCalledWith(expect.objectContaining({ kind: 'workout', source_id: 's7', title: 'Push day', caption: 'New bench best', visibility: 'friends' })));
    await waitFor(() => expect(mockApi.getFeed).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('share-caption')).not.toBeOnTheScreen();
  });

  it('doesn’t offer a workout again while its post is waiting to send', async () => {
    mockQueue = [{ type: 'CREATE_POST', payload: { source_id: 's7' } }];
    mockApi.getFeed.mockResolvedValue({ data: [post()], next_cursor: null });
    render(<FriendsFeed />);
    fireEvent.press(await screen.findByTestId('feed-share'));
    expect(await screen.findByText('Waiting to send')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('share-pick-s7'));
    expect(screen.queryByTestId('share-caption')).not.toBeOnTheScreen();
  });

  it('says it couldn’t load, not that there’s nothing to share', async () => {
    mockHistoryState = { data: null, loading: false, failed: true, refresh: jest.fn() };
    mockApi.getFeed.mockResolvedValue({ data: [post()], next_cursor: null });
    render(<FriendsFeed />);
    fireEvent.press(await screen.findByTestId('feed-share'));
    expect(await screen.findByText('Couldn’t load your activities')).toBeOnTheScreen();
    expect(screen.queryByText('Nothing to share yet')).not.toBeOnTheScreen();
  });

  it('reloads when the app comes back after a while, not after a glance away', async () => {
    const heard: ((s: string) => void)[] = [];
    // Swapped by hand: restoring a spy would also wipe jest-expo's own mock of it.
    const listen = AppState.addEventListener;
    AppState.addEventListener = ((_t: string, l: (s: string) => void) => {
      heard.push(l);
      return { remove: jest.fn() };
    }) as never;
    const now = jest.spyOn(Date, 'now');
    const base = new Date().getTime();
    const go = (state: string, at: number) => { now.mockReturnValue(base + at); act(() => heard.forEach((l) => l(state))); };
    mockApi.getFeed.mockResolvedValue({ data: [post()], next_cursor: null });
    render(<FriendsFeed />);
    await screen.findByText('Leg day');
    go('background', 0);
    go('active', 5_000);
    expect(mockApi.getFeed).toHaveBeenCalledTimes(1);
    go('background', 10_000);
    go('active', 120_000);
    await waitFor(() => expect(mockApi.getFeed).toHaveBeenCalledTimes(2));
    now.mockRestore();
    AppState.addEventListener = listen;
  });

  it('sends /feed to Home’s Feed tab', () => {
    render(<FeedScreen />);
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/', params: { tab: 'feed' } });
  });
});

const later = <T,>() => {
  let done!: (v: T) => void;
  const promise = new Promise<T>((r) => { done = r; });
  return { promise, done };
};
const lift = (name: string) => ({ name, tracking_type: 'weight_reps', sets: 3, best_weight_kg: 40, best_reps: 10, best_assist_kg: null, best_duration_sec: null, best_distance_m: null });

describe('Feed and post page agree', () => {
  it('fast taps go out one at a time and end on the last one', async () => {
    const first = later<unknown>();
    mockApi.getFeed.mockResolvedValue({ data: [post()], next_cursor: null });
    mockApi.setPostProps.mockReturnValueOnce(first.promise).mockResolvedValue({ gave_props: false, props_count: 1 });
    render(<FriendsFeed />);
    const button = await screen.findByTestId('post-props-p1');
    for (let i = 0; i < 4; i++) fireEvent.press(button); // give, take back, give, take back
    expect(screen.getByText('1 Prop')).toBeOnTheScreen();
    await waitFor(() => expect(mockApi.setPostProps).toHaveBeenCalledTimes(1));
    await act(async () => first.done({ gave_props: true, props_count: 2 }));
    await waitFor(() => expect(mockApi.setPostProps).toHaveBeenCalledTimes(2));
    expect(mockApi.setPostProps).toHaveBeenLastCalledWith('p1', false);
    expect(screen.getByText('1 Prop')).toBeOnTheScreen();
  });

  it('opens with the tap just made, and an older answer can’t undo it', async () => {
    const tap = later<unknown>();
    mockApi.getFeed.mockResolvedValue({ data: [post()], next_cursor: null });
    mockApi.setPostProps.mockReturnValue(tap.promise);
    const feed = render(<FriendsFeed />);
    fireEvent.press(await screen.findByTestId('post-props-p1'));
    feed.unmount();
    // The page's read left before the tap reached the server.
    const read = later<Post>();
    mockParams = { id: 'p1' };
    mockApi.getPost.mockReturnValue(read.promise);
    mockApi.getComments.mockResolvedValue({ data: [], next_cursor: null });
    render(<PostScreen />);
    expect(screen.getByText('2 Props')).toBeOnTheScreen(); // at once, no loading
    await act(async () => tap.done({ gave_props: true, props_count: 2 }));
    await act(async () => read.done(post()));
    expect(screen.getByText('2 Props')).toBeOnTheScreen();
  });

  it('shows a comment at once, empties the box, and gives the words back when refused', async () => {
    const answer = later<unknown>();
    mockParams = { id: 'p1' };
    mockApi.getPost.mockResolvedValue(post());
    mockApi.getComments.mockResolvedValue({ data: [], next_cursor: null });
    mockApi.addComment.mockReturnValueOnce(answer.promise);
    render(<PostScreen />);
    fireEvent.changeText(await screen.findByTestId('comment-input'), 'So strong');
    fireEvent.press(screen.getByTestId('comment-send'));
    expect(screen.getByText('So strong')).toBeOnTheScreen();
    expect(screen.getByText('1 Comment')).toBeOnTheScreen();
    expect(screen.getByTestId('comment-input').props.value).toBe('');
    await act(async () => answer.done(Promise.reject(Object.assign(new Error('x'), { status: 429, code: 'COMMENT_REPEAT' }))));
    expect(screen.getByTestId('comment-input').props.value).toBe('So strong');
    expect(screen.getByText('Comment')).toBeOnTheScreen();
  });

  it('says when posts arrive above what you’re reading', async () => {
    const at = (id: string, hour: number) => post({ id, created_at: `2026-12-16T${hour}:00:00Z` });
    mockApi.getFeed.mockResolvedValue({ data: [at('p1', 10)], next_cursor: null });
    render(<FriendsFeed />);
    await screen.findByTestId('post-p1');
    const scroll = (y: number) => fireEvent.scroll(screen.getByTestId('feed-list'), { nativeEvent: { contentOffset: { y, x: 0 }, contentSize: { height: 5000, width: 400 }, layoutMeasurement: { height: 800, width: 400 } } });
    scroll(900);
    mockApi.getFeed.mockResolvedValue({ data: [at('p3', 12), at('p2', 11), at('p1', 10)], next_cursor: null });
    await act(async () => screen.getByTestId('feed-list').props.refreshControl.props.onRefresh());
    expect(screen.getByText('2 new posts')).toBeOnTheScreen();
    scroll(0);
    expect(screen.queryByText('2 new posts')).not.toBeOnTheScreen();
  });

  it('opens every exercise on the card', async () => {
    const w = post().workout!;
    mockApi.getFeed.mockResolvedValue({ data: [post({ workout: { ...w, exercise_count: 5, top: ['A', 'B', 'C'].map(lift), more: ['Calf Raise', 'Plank Row'].map(lift) } })], next_cursor: null });
    render(<FriendsFeed />);
    const strip = await screen.findByLabelText('A, 40 kg × 10. Show all 5 exercises');
    expect(screen.getByText('4 more')).toBeOnTheScreen();
    expect(screen.queryByText('B')).toBeNull();
    // Native ScrollView includes the filter header at index 0. Anchor the first post.
    expect(screen.getByTestId('feed-list').props.maintainVisibleContentPosition.minIndexForVisible).toBe(1);
    fireEvent.press(strip);
    expect(screen.getByText('Plank Row')).toBeOnTheScreen();
    expect(mockPush).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('Show less'));
    expect(screen.queryByText('Plank Row')).not.toBeOnTheScreen();
  });
});

describe('Post page', () => {
  it('shows comments and sends a quick reply', async () => {
    mockParams = { id: 'p1' };
    mockApi.getPost.mockResolvedValue(post());
    mockApi.getComments.mockResolvedValue({ data: [{ id: 'c1', post_id: 'p1', author, body: 'Beast!', created_at: new Date().toISOString() }], next_cursor: null });
    mockApi.addComment.mockImplementation(async (_p: string, id: string, body: string) => ({ id: 'srv', post_id: 'p1', author: { ...author, id: 'me' }, body, created_at: new Date().toISOString(), client: id }));
    render(<PostScreen />);
    expect(await screen.findByText('Beast!')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('quick-reply-Kya baat!'));
    await waitFor(() => expect(mockApi.addComment).toHaveBeenCalledWith('p1', expect.any(String), 'Kya baat!'));
    await waitFor(() => expect(screen.getAllByText('Kya baat!').length).toBe(2)); // the reply button and the comment
  });

  it('offline: opens the copy the feed saved, else offers to try again', async () => {
    mockParams = { id: 'p1' };
    mockApi.getPost.mockRejectedValue(new Error('network'));
    mockApi.getComments.mockRejectedValue(new Error('network'));
    const { unmount } = render(<PostScreen />);
    fireEvent.press(await screen.findByText('Try again'));
    await waitFor(() => expect(mockApi.getPost).toHaveBeenCalledTimes(2));
    unmount();
    mockSaved = { 'feed:me': { data: [post()], next_cursor: null } };
    render(<PostScreen />);
    expect(await screen.findByText('Leg day')).toBeOnTheScreen();
    expect(screen.queryByText('Try again')).not.toBeOnTheScreen();
  });

  it('says so when the post is gone', async () => {
    mockParams = { id: 'p9' };
    mockApi.getPost.mockRejectedValue(Object.assign(new Error('nf'), { status: 404 }));
    mockApi.getComments.mockResolvedValue({ data: [], next_cursor: null });
    render(<PostScreen />);
    expect(await screen.findByTestId('post-gone')).toBeOnTheScreen();
  });
});

describe('Feed browsing', () => {
  const pull = () => screen.getByTestId('feed-list').props.refreshControl.props.onRefresh();
  const roam = post({ id: 'roam', workout: undefined, title: 'Park loop', kind: 'roam', pr_count: 0,
    roam: { name: null, activity_type: 'run', started_at: new Date().toISOString(), distance_m: 4200, moving_time_sec: 1234,
      avg_speed_mps: 3, avg_pace_sec_per_km: 294, elevation_gain_m: null, route_polyline: '??gEgE' } });

  it('expands and collapses a caption in place and gives props on a double tap', async () => {
    mockApi.getFeed.mockResolvedValue({ data: [post({ caption: 'One\nTwo\nThree\nFour' })], next_cursor: null });
    mockApi.setPostProps.mockResolvedValue({ gave_props: true, props_count: 2 });
    render(<FriendsFeed />);
    fireEvent.press(await screen.findByText('Read more'));
    expect(screen.getByTestId('post-caption-p1').props.accessibilityState.expanded).toBe(true);
    fireEvent.press(screen.getByText('Show less'));
    const hero = screen.getByTestId('post-hero-p1');
    fireEvent.press(hero);
    fireEvent.press(hero);
    await waitFor(() => expect(mockApi.setPostProps).toHaveBeenCalledWith('p1', true));
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('filters a complete list instantly and never draws a hidden map', async () => {
    mockApi.getFeed.mockResolvedValue({ data: [post(), { ...roam, show_map: false }], next_cursor: null });
    render(<FriendsFeed />);
    await screen.findByText('Park loop');
    expect(screen.queryByTestId('post-route', { includeHiddenElements: true })).toBeNull();
    fireEvent.press(screen.getByTestId('feed-filter-prs'));
    expect(screen.queryByText('Park loop')).toBeNull();
    expect(screen.getByText('Leg day')).toBeOnTheScreen();
    fireEvent.press(screen.getByTestId('feed-filter-roam'));
    expect(screen.queryByText('Leg day')).toBeNull();
    expect(screen.getByText('Park loop')).toBeOnTheScreen();
    expect(mockApi.getFeed).toHaveBeenCalledTimes(1);
  });

  it('never says a filter is complete while older matches load, and offers a retry', async () => {
    let fail!: (e: Error) => void;
    mockApi.getFeed.mockResolvedValueOnce({ data: [post()], next_cursor: 'older' })
      .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }))
      .mockResolvedValue({ data: [post(), post({ id: 'p9', title: 'Older lift' })], next_cursor: null });
    render(<FriendsFeed />);
    await screen.findByTestId('post-p1');
    fireEvent.press(screen.getByTestId('feed-filter-workout'));
    expect(screen.getByTestId('post-p1')).toBeOnTheScreen();
    expect(screen.queryByText('That’s everything for now.')).toBeNull();
    fireEvent(screen.getByTestId('feed-list'), 'endReached');
    expect(mockApi.getFeed).toHaveBeenCalledTimes(2);
    await act(async () => fail(new Error('offline')));
    expect(screen.queryByText('That’s everything for now.')).toBeNull();
    fireEvent.press(await screen.findByTestId('feed-retry-more'));
    expect(await screen.findByTestId('post-p9')).toBeOnTheScreen();
    expect(await screen.findByText('That’s everything for now.')).toBeOnTheScreen();
  });

  it('loads older matches from the server and ignores the previous filter’s response', async () => {
    const old = later<unknown>();
    mockApi.getFeed.mockResolvedValueOnce({ data: [post()], next_cursor: 'more' })
      .mockReturnValueOnce(old.promise).mockResolvedValueOnce({ data: [roam], next_cursor: null });
    render(<FriendsFeed />);
    await screen.findByText('Leg day');
    fireEvent.press(screen.getByTestId('feed-filter-workout'));
    fireEvent.press(screen.getByTestId('feed-filter-roam'));
    expect(await screen.findByTestId('post-route', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(mockApi.getFeed).toHaveBeenLastCalledWith(null, undefined, 'roam');
    await act(async () => old.done({ data: [post()], next_cursor: null }));
    expect(screen.queryByText('Leg day')).toBeNull();
    expect(screen.getByText('Park loop')).toBeOnTheScreen();
  });

  it('ignores refreshes that finish out of order', async () => {
    const old = later<unknown>();
    mockApi.getFeed.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ data: [roam], next_cursor: null });
    render(<FriendsFeed />);
    await act(pull);
    await act(async () => old.done({ data: [post()], next_cursor: null }));
    expect(screen.queryByText('Leg day')).toBeNull();
    expect(screen.getByText('Park loop')).toBeOnTheScreen();
  });

  it('retries the same cursor in place and keeps existing posts', async () => {
    mockApi.getFeed.mockResolvedValueOnce({ data: [post()], next_cursor: 'older' }).mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ data: [roam], next_cursor: null });
    render(<FriendsFeed />);
    await screen.findByText('Leg day');
    fireEvent(screen.getByTestId('feed-list'), 'endReached');
    fireEvent.press(await screen.findByTestId('feed-retry-more'));
    expect(await screen.findByText('Park loop')).toBeOnTheScreen();
    expect(screen.getByText('Leg day')).toBeOnTheScreen();
    expect(mockApi.getFeed).toHaveBeenLastCalledWith('older');
  });
});
