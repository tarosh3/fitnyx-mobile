import type { User } from '@supabase/supabase-js';
import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, type FlatList, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ScreenEdgeFade } from '@/src/components/ui/ScreenEdgeFade';
import { FeedPage } from '@/src/features/feed/FeedPage';
import { useHomeFeed } from '@/src/features/feed/data';
import { countUse } from '@/src/features/usage/store';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { haptic } from '@/src/lib/haptics';
import type { Post } from '@/src/lib/api/posts';
import type { UserProfile } from '@/src/lib/api/users';
import { HomeHeader } from './components/HomeHeader';
import { setHomeHandlers, type HomeTab } from './homeTabs';
import { MobileHome } from './MobileHome';

// Feed pagination and reactions update this parent. Keep Today and the
// notification bell out of that work unless their own inputs change.
const TodayPage = React.memo(MobileHome);
const Header = React.memo(HomeHeader);

/**
 * Home: Today and Feed, side by side. Tap a title or swipe. The feed is read
 * once here, for the "new" count and the Feed page. Without the social_feed
 * flag there is only Today.
 */
export function HomeScreen({ user, avatarUrl, userProfile }: { user: User; avatarUrl?: string | null; userProfile?: UserProfile | null }) {
  const c = useThemeColors();
  const { width, fontScale } = useWindowDimensions();
  const params = useLocalSearchParams<{ tab?: string }>();
  const feed = useHomeFeed();
  const tabs = useMemo<HomeTab[]>(() => (feed.on ? ['today', 'feed'] : ['today']), [feed.on]);
  const [tab, setTab] = useState<HomeTab>(params.tab === 'feed' && feed.on ? 'feed' : 'today');
  // Built on the first visit (or the first swipe), then kept with its scroll position.
  const [feedOpened, setFeedOpened] = useState(tab === 'feed');
  const pager = useRef<ScrollView>(null);
  const todayScroll = useRef<ScrollView>(null);
  const feedScroll = useRef<FlatList<Post>>(null);
  const feedOffset = useRef(0);
  const x = useRef(new Animated.Value(tab === 'feed' ? width : 0)).current;
  const trackSwipe = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true }), [x]);
  const position = useMemo(() => Animated.divide(x, Math.max(1, width)), [x, width]);

  const show = useCallback((next: HomeTab, animated = true) => {
    if (next === 'feed') setFeedOpened(true);
    setTab(next);
    pager.current?.scrollTo({ x: next === 'feed' ? width : 0, animated });
  }, [width]);

  useEffect(() => { if (tab === 'feed') countUse('feed'); }, [tab]);

  const tabRef = useRef(tab);
  tabRef.current = tab;

  // `/?tab=feed` (a link to the feed) opens it, also when Home is already there.
  useEffect(() => {
    if (params.tab === 'feed' && feed.on) show('feed', false);
  }, [params.tab, feed.on, show]);

  useEffect(() => setHomeHandlers({
    tab,
    reselect: () => {
      if (tabRef.current === 'today') todayScroll.current?.scrollTo({ y: 0, animated: true });
      else if (feedOffset.current > 8) feedScroll.current?.scrollToOffset({ offset: 0, animated: true });
      else show('today');
    },
    back: () => {
      if (tabRef.current !== 'feed') return false;
      show('today');
      return true;
    },
  }), [show, tab]);

  const select = useCallback((next: HomeTab) => {
    if (next !== tabRef.current) {
      haptic.selection();
      show(next);
    } else if (next === 'feed') {
      feedScroll.current?.scrollToOffset({ offset: 0, animated: true });
    }
  }, [show]);

  const settled = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next: HomeTab = Math.round(e.nativeEvent.contentOffset.x / width) === 1 ? 'feed' : 'today';
    if (next === tabRef.current) return;
    haptic.selection();
    setTab(next);
  };

  const name = [userProfile?.first_name, userProfile?.last_name].filter(Boolean).join(' ') || userProfile?.username || user.user_metadata?.first_name || 'Athlete';
  const hidden = (t: HomeTab) => ({ accessibilityElementsHidden: tab !== t, importantForAccessibility: tab === t ? 'auto' as const : 'no-hide-descendants' as const });
  return (
    <View style={[styles.fill, { backgroundColor: c.background }]}>
      {/* Dynamic Type changes invalidate measured tab positions. */}
      <Header key={fontScale} tabs={tabs} tab={tab} onSelect={select}
        position={position} unseen={tab === 'feed' ? 0 : feed.unseen} avatarUrl={avatarUrl} name={name} />
      <View style={styles.fill}>
        <Animated.ScrollView
          ref={pager}
          testID="home-pager"
          horizontal
          pagingEnabled
          scrollEnabled={tabs.length > 1}
          bounces={false}
          overScrollMode="never"
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={trackSwipe}
          onScrollBeginDrag={() => setFeedOpened(true)}
          onMomentumScrollEnd={settled}
          // First layout, or a new width (rotation, split screen): stay on the open page, not between two.
          onContentSizeChange={() => pager.current?.scrollTo({ x: tabRef.current === 'feed' ? width : 0, animated: false })}
        >
          <View style={{ width }} {...hidden('today')}>
            <TodayPage user={user} userProfile={userProfile} scrollRef={todayScroll} />
          </View>
          {tabs.length > 1 ? (
            <View style={{ width }} {...hidden('feed')}>
              {feedOpened ? (
                <FeedPage feed={feed} active={tab === 'feed'} listRef={feedScroll} onOffset={(y) => { feedOffset.current = y; }} />
              ) : null}
            </View>
          ) : null}
        </Animated.ScrollView>
        <ScreenEdgeFade edge="top" inset={0} fade={12} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
