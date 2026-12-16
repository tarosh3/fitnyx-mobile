import { useRouter } from 'expo-router';
import { Dumbbell, LayoutGrid, Plus, Route, Trophy, UserPlus } from 'lucide-react-native';
import React, { type RefObject, useEffect, useState } from 'react';
import { type FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { bottomNavClearance } from '@/src/components/navigation/bottomNavLayout';
import { useFriends } from '@/src/features/friends/data';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { haptic } from '@/src/lib/haptics';
import type { FeedFilter, Post } from '@/src/lib/api/posts';
import { useWorkoutOverlayInset } from '@/src/providers/WorkoutOverlayProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { useFilteredFeed, type HomeFeed, type PostList } from './data';
import { caughtUpIndex } from './model';
import { PostListView } from './ui/PostListView';
import { ShareActivitySheet } from './ui/ShareActivitySheet';

/** Home's Feed page: share something, then what friends have been doing. */
export function FeedPage({ feed, active, listRef, onOffset }: {
  feed: HomeFeed;
  /** The page is the one showing: only then do posts count as seen. */
  active: boolean;
  listRef?: RefObject<FlatList<Post> | null>; onOffset?: (y: number) => void;
}) {
  const c = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const icons = width < 365 || (width - 130) / Math.min(1.2, fontScale) < 228;
  const workoutInset = useWorkoutOverlayInset();
  const { list, seenAt, mark } = feed;
  const [filter, setFilter] = useState<FeedFilter | 'all'>('all');
  const [sharing, setSharing] = useState(false);
  // The "caught up" line marks what was new when the page was opened; looking moves "seen" on.
  const [seenOnOpen, setSeenOnOpen] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!active) setSeenOnOpen(undefined);
    else if (seenAt !== undefined) setSeenOnOpen((prev) => (prev === undefined ? seenAt : prev));
  }, [active, seenAt]);
  useEffect(() => {
    if (active && filter === 'all' && seenOnOpen !== undefined && list.posts?.length) mark(list.posts);
  }, [active, filter, seenOnOpen, list.posts, mark]);
  // Today and Feed share one screen: swiping here isn't a focus, so a feed left alone for a while is read again.
  const { refreshIfOld } = list;
  useEffect(() => {
    if (active) refreshIfOld();
  }, [active, refreshIfOld]);
  const divider = list.posts && seenOnOpen !== undefined ? caughtUpIndex(list.posts, seenOnOpen) : -1;

  const select = (next: typeof filter) => {
    if (next === filter) return;
    haptic.light();
    onOffset?.(0);
    setFilter(next);
  };
  const common = {
    listRef, onOffset,
    header: (
      <View style={styles.tools}>
        <View style={[styles.filters, { backgroundColor: c.surface }]} accessibilityRole="tablist">
          {filters.map(({ key, label, Icon }) => {
            const selected = filter === key;
            return (
              <Pressable key={key} hitSlop={{ top: 3, bottom: 3 }} accessibilityRole="tab" accessibilityState={{ selected }} testID={`feed-filter-${key}`}
                accessibilityLabel={key === 'prs' ? 'Personal records' : label} onPress={() => select(key)}
                style={({ pressed }) => [styles.filter, selected && { backgroundColor: c.accentSoft }, pressed && styles.pressed]}>
                {icons ? <Icon size={19} color={selected ? c.accent : c.mutedText} /> : (
                  <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.filterText, { color: selected ? c.accent : c.mutedText }]}>{label}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
        <Pressable testID="feed-friends" onPress={() => router.push('/friends?tab=find')} accessibilityRole="button"
          accessibilityLabel="Find friends" style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
          <UserPlus size={21} color={c.text} />
        </Pressable>
        <Pressable testID="feed-share" onPress={() => setSharing(true)} accessibilityRole="button"
          accessibilityLabel="Share a workout or Roam" style={({ pressed }) => [styles.tool, pressed && styles.pressed]}>
          <View style={[styles.plus, { backgroundColor: c.primary }]}><Plus size={23} color={c.primaryText} strokeWidth={2.3} /></View>
        </Pressable>
      </View>
    ),
    end: <EndOfFeed />,
    contentStyle: [styles.list, { paddingBottom: bottomNavClearance(insets.bottom) + spacing['2xl'] + workoutInset,
      paddingLeft: Math.max(insets.left, spacing.base), paddingRight: Math.max(insets.right, spacing.base) }],
  };
  return (
    <View testID="feed-page" style={styles.fill}>
      {filter === 'all' ? (
        <PostListView {...common} list={list} divider={divider} empty={<NoPosts onShare={() => setSharing(true)} />} />
      ) : (
        <FilteredPosts key={filter} {...common} all={list} filter={filter} active={active}
          empty={<IllustratedEmpty art="feedNothingYet" title={emptyTitle[filter]} action="See all posts" onAction={() => select('all')} />} />
      )}
      <ShareActivitySheet visible={sharing} posts={list.posts ?? []} onClose={() => setSharing(false)} onShared={() => {
        setFilter('all');
        onOffset?.(0);
        list.refresh();
        listRef?.current?.scrollToOffset({ offset: 0, animated: true });
      }} />
    </View>
  );
}

const filters = [
  { key: 'all', label: 'All', Icon: LayoutGrid },
  { key: 'workout', label: 'Workouts', Icon: Dumbbell },
  { key: 'roam', label: 'Roams', Icon: Route },
  { key: 'prs', label: 'PRs', Icon: Trophy },
] as const;
const emptyTitle = { workout: 'No workouts shared yet', roam: 'No Roams shared yet', prs: 'No personal records shared yet' };

function FilteredPosts({ all, filter, active, ...props }: Omit<React.ComponentProps<typeof PostListView>, 'list'> & {
  all: PostList; filter: FeedFilter; active: boolean;
}) {
  const list = useFilteredFeed(all, filter);
  const { refreshIfOld } = list;
  useEffect(() => { if (active) refreshIfOld(); }, [active, refreshIfOld]);
  return <PostListView list={list} {...props} />;
}

/** No posts: without friends the way out is finding some; with friends, going first. */
function NoPosts({ onShare }: { onShare: () => void }) {
  const router = useRouter();
  const friends = useFriends();
  const none = friends.data != null && friends.data.friends.length === 0;
  return (
    <View testID="feed-empty">
      {none ? (
        <IllustratedEmpty art="feedFriends" title="Better with friends" detail="Add a friend to see their workouts and Roams here, and cheer them on with Props."
          action="Find friends" onAction={() => router.push('/friends?tab=find')} />
      ) : (
        <IllustratedEmpty art="feedFirstPost" title="Be the first to post" detail="Share your last workout or Roam. Your friends will see it here."
          action="Share something" onAction={onShare} />
      )}
    </View>
  );
}

function EndOfFeed() {
  const c = useThemeColors();
  const router = useRouter();
  return (
    <View style={styles.end}>
      <Text style={[styles.endText, { color: c.mutedText }]}>That’s everything for now.</Text>
      <Pressable onPress={() => router.push('/friends?tab=find')} accessibilityRole="button" hitSlop={10}>
        <Text style={[styles.endLink, { color: c.accent }]}>Find more friends</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingTop: spacing.sm },
  pressed: { opacity: 0.8 },
  tools: { flexDirection: 'row', alignItems: 'center', paddingBottom: 10, gap: 3, marginRight: -3 },
  filters: { flex: 1, flexDirection: 'row', borderRadius: radii.pill, paddingHorizontal: 3, marginRight: 2 },
  filter: { flexGrow: 1, flexShrink: 1, alignItems: 'center', justifyContent: 'center', minWidth: 44, height: 38,
    marginVertical: 3, paddingHorizontal: 3, borderRadius: radii.pill },
  filterText: { fontFamily: type.weight.semibold, fontSize: 14, letterSpacing: -0.25 },
  tool: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  plus: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  end: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm },
  endText: { fontFamily: type.weight.regular, fontSize: 14 },
  endLink: { fontFamily: type.weight.semibold, fontSize: 14, lineHeight: 24 },
});
