import { useRouter } from 'expo-router';
import React, { type ReactElement, type RefObject, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Skeleton } from '@/src/components/ui/Skeleton';
import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { usePostActions } from '../actions';
import type { PostList } from '../data';
import { PostCard } from './PostCard';
import { PostMenu } from './PostMenu';

/** A scrolling list of posts with everything a post can do: the Feed tab and a person's posts. */
export function PostListView({ list, divider = -1, header, empty, end, contentStyle, listRef, onOffset }: {
  list: PostList;
  /** Index the "caught up" line sits above; -1 = none. */
  divider?: number;
  header?: ReactElement | null; empty: ReactElement;
  /** Shown under the last post once everything is loaded. */
  end?: ReactElement | null;
  contentStyle?: StyleProp<ViewStyle>; listRef?: RefObject<FlatList<Post> | null>; onOffset?: (y: number) => void;
}) {
  const c = useThemeColors();
  const router = useRouter();
  const actions = usePostActions();
  const [menuPost, setMenuPost] = useState<Post | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const open = (p: Post) => router.push(`/post/${p.id}`);

  const refresh = async () => {
    setRefreshing(true);
    await list.refresh();
    setRefreshing(false);
  };

  const renderItem = ({ item, index }: { item: Post; index: number }) => (
    <View style={styles.item}>
      {index === divider ? <CaughtUp /> : null}
      <PostCard post={item} onOpen={() => open(item)} onProps={() => actions.toggleProps(item)} onDoubleTap={() => actions.giveProps(item)}
        onMenu={() => setMenuPost(item)} onComment={() => router.push(`/post/${item.id}?comment=1`)} />
    </View>
  );

  const waiting = !list.posts && list.loading;
  return (
    <>
      <FlatList
        ref={listRef}
        testID="feed-list"
        style={styles.fill}
        data={list.posts ?? []}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        contentContainerStyle={[styles.list, contentStyle]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} colors={[c.primary]} />}
        onScroll={onOffset ? (e) => onOffset(e.nativeEvent.contentOffset.y) : undefined}
        scrollEventThrottle={64}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.6}
        ListHeaderComponent={header || (list.failed && list.posts) ? (
          <View style={styles.item}>
            {header}
            {list.failed && list.posts ? <Text style={[styles.offline, { color: c.mutedText }]}>Couldn’t refresh. Showing what was saved.</Text> : null}
          </View>
        ) : null}
        ListFooterComponent={list.loadingMore ? <ActivityIndicator color={c.accent} style={styles.more} />
          : list.posts?.length && !list.hasMore ? end ?? null : null}
        ListEmptyComponent={waiting ? <PostSkeletons />
          : !list.posts ? <IllustratedEmpty art="start" title="Couldn’t load posts" detail="Check your connection, then try again." action="Try again" onAction={list.refresh} />
            : empty}
      />
      <PostMenu post={menuPost} onClose={() => setMenuPost(null)}
        onEdit={async (p, changes) => !!(await actions.edit(p, changes))}
        onDelete={actions.remove} onMute={actions.mute} onReport={(p, reason) => actions.report({ post: p }, reason)} />
    </>
  );
}

function CaughtUp() {
  const c = useThemeColors();
  return (
    <View style={styles.caught} accessibilityRole="text">
      <View style={[styles.rule, { backgroundColor: c.border }]} />
      <Text style={[styles.caughtText, { color: c.mutedText }]}>You’re all caught up</Text>
      <View style={[styles.rule, { backgroundColor: c.border }]} />
    </View>
  );
}

/** Post-shaped placeholders, so cards don't jump in over a spinner. */
function PostSkeletons() {
  const c = useThemeColors();
  const tone = { backgroundColor: c.background };
  return (
    <View testID="feed-loading" accessible accessibilityRole="progressbar" accessibilityLabel="Loading posts" style={styles.item}>
      {[0, 1].map((i) => (
        <View key={i} style={[styles.skeleton, { backgroundColor: c.card }]}>
          <View style={styles.skeletonHead}>
            <Skeleton width={40} height={40} radius={20} style={tone} />
            <View style={styles.skeletonText}><Skeleton width="46%" height={14} style={tone} /><Skeleton width="30%" height={12} style={tone} /></View>
          </View>
          <Skeleton width="70%" height={20} style={tone} />
          <Skeleton height={150} radius={radii.lg} style={tone} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { gap: spacing.lg, paddingBottom: spacing['2xl'] },
  item: { gap: spacing.lg },
  offline: { fontFamily: type.weight.regular, fontSize: 13 },
  more: { marginVertical: spacing.lg },
  caught: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  caughtText: { fontFamily: type.weight.medium, fontSize: 13 },
  skeleton: { borderRadius: radii['2xl'], padding: spacing.base, gap: spacing.md },
  skeletonHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  skeletonText: { flex: 1, gap: spacing.sm },
});
