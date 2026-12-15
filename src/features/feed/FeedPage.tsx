import { useRouter } from 'expo-router';
import { Plus, UserPlus } from 'lucide-react-native';
import React, { type RefObject, useEffect, useState } from 'react';
import { type FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { bottomNavClearance } from '@/src/components/navigation/bottomNavLayout';
import { Avatar } from '@/src/components/ui/Avatar';
import { useFriends } from '@/src/features/friends/data';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { useWorkoutOverlayInset } from '@/src/providers/WorkoutOverlayProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { useMe, type HomeFeed } from './data';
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
  const insets = useSafeAreaInsets();
  const workoutInset = useWorkoutOverlayInset();
  const { list, seenAt, mark } = feed;
  const [sharing, setSharing] = useState(false);
  // The "caught up" line marks what was new when the page was opened; looking moves "seen" on.
  const [seenOnOpen, setSeenOnOpen] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!active) setSeenOnOpen(undefined);
    else if (seenAt !== undefined) setSeenOnOpen((prev) => (prev === undefined ? seenAt : prev));
  }, [active, seenAt]);
  useEffect(() => {
    if (active && seenOnOpen !== undefined && list.posts?.length) mark(list.posts);
  }, [active, seenOnOpen, list.posts, mark]);
  const divider = list.posts && seenOnOpen !== undefined ? caughtUpIndex(list.posts, seenOnOpen) : -1;

  return (
    <View testID="feed-page" style={styles.fill}>
      <PostListView list={list} divider={divider} listRef={listRef} onOffset={onOffset}
        header={<ShareRow onShare={() => setSharing(true)} />}
        empty={<NoPosts onShare={() => setSharing(true)} />}
        end={<EndOfFeed />}
        contentStyle={[styles.list, { paddingBottom: bottomNavClearance(insets.bottom) + spacing['2xl'] + workoutInset,
          paddingLeft: Math.max(insets.left, spacing.base), paddingRight: Math.max(insets.right, spacing.base) }]} />
      <ShareActivitySheet visible={sharing} posts={list.posts ?? []} onClose={() => setSharing(false)} onShared={() => {
        list.refresh();
        listRef?.current?.scrollToOffset({ offset: 0, animated: true });
      }} />
    </View>
  );
}

/** Always at the top: post something, or bring in more friends. */
function ShareRow({ onShare }: { onShare: () => void }) {
  const c = useThemeColors();
  const router = useRouter();
  const me = useMe();
  return (
    <View style={styles.shareRow}>
      <Pressable testID="feed-share" onPress={onShare} accessibilityRole="button" accessibilityLabel="Share a workout or Roam"
        style={({ pressed }) => [styles.share, { backgroundColor: c.card }, pressed && styles.pressed]}>
        <Avatar uri={me?.avatar_url || null} name={me?.name || me?.username} size={36} />
        <Text maxFontSizeMultiplier={1.2} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.shareText, { color: c.mutedText }]} numberOfLines={2}>Share a workout or Roam</Text>
        <View style={[styles.plus, { backgroundColor: c.accentSoft }]}><Plus size={20} color={c.accent} strokeWidth={2.4} /></View>
      </Pressable>
      <Pressable testID="feed-friends" onPress={() => router.push('/friends?tab=find')} accessibilityRole="button" accessibilityLabel="Find friends"
        style={({ pressed }) => [styles.friends, { backgroundColor: c.card }, pressed && styles.pressed]}>
        <UserPlus size={21} color={c.text} strokeWidth={1.9} />
      </Pressable>
    </View>
  );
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
  list: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingTop: spacing.md },
  pressed: { opacity: 0.8 },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  share: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, borderRadius: radii.pill, paddingHorizontal: 10 },
  shareText: { flex: 1, fontFamily: type.weight.medium, fontSize: 15 },
  plus: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  friends: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  end: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm },
  endText: { fontFamily: type.weight.regular, fontSize: 14 },
  endLink: { fontFamily: type.weight.semibold, fontSize: 14, lineHeight: 24 },
});
