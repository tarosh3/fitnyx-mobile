import { useRouter } from 'expo-router';
import React, { type ReactElement, type RefObject, useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Skeleton } from '@/src/components/ui/Skeleton';
import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { usePostActions } from '../actions';
import { useMe, type PostList } from '../data';
import { NewPostsPill, useNewPosts } from './NewPostsPill';
import { PostCard, type PostCardActions } from './PostCard';
import { PostMenu } from './PostMenu';
import { PropsSheet } from './PostSheets';

/** A scrolling list of posts with everything a post can do: the Feed tab and a person's posts. */
export function PostListView({ list, oneAuthor = false, divider = -1, header, empty, end, contentStyle, listRef, onOffset }: {
  list: PostList;
  /** All by one person: their name doesn't open this same list again. */
  oneAuthor?: boolean;
  /** Index the "caught up" line sits above; -1 = none. */
  divider?: number;
  header?: ReactElement | null; empty: ReactElement;
  /** Shown under the last post once everything is loaded. */
  end?: ReactElement | null;
  contentStyle?: StyleProp<ViewStyle>; listRef?: RefObject<FlatList<Post> | null>; onOffset?: (y: number) => void;
}) {
  const c = useThemeColors();
  const router = useRouter();
  const me = useMe();
  const actions = usePostActions();
  const { toggleProps, giveProps } = actions;
  const [menuPost, setMenuPost] = useState<Post | null>(null);
  const [giversOf, setGiversOf] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const ownRef = useRef<FlatList<Post>>(null);
  const ref = listRef ?? ownRef;
  const fresh = useNewPosts(list.posts);
  // One object for every card, kept between renders: a tap redraws one card, not the list.
  const on = useMemo<PostCardActions>(() => ({
    open: (p) => router.push(`/post/${p.id}`),
    comment: (p) => router.push(`/post/${p.id}?comment=1`),
    author: oneAuthor ? undefined : (a) => router.push(`/feed?user_id=${a.id === me?.id ? 'me' : a.id}`),
    props: toggleProps,
    doubleTap: giveProps,
    givers: (p) => setGiversOf(p.id),
    menu: setMenuPost,
  }), [giveProps, me?.id, oneAuthor, router, toggleProps]);

  const refresh = async () => {
    setRefreshing(true);
    try { await list.refresh(); } finally { setRefreshing(false); }
  };

  const separator = useCallback(() => <View style={[styles.separator, { backgroundColor: c.border }]} />, [c.border]);
  const renderItem = useCallback(({ item, index }: { item: Post; index: number }) => (
    <View style={styles.item}>
      {index === divider ? <CaughtUp /> : null}
      <PostCard post={item} me={me} on={on} />
    </View>
  ), [divider, me, on]);

  const waiting = !list.posts && list.loading;
  return (
    <>
      <FlatList
        ref={ref}
        testID="feed-list"
        style={styles.fill}
        data={list.posts ?? []}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        ItemSeparatorComponent={separator}
        contentContainerStyle={[styles.list, contentStyle]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} colors={[c.primary]} />}
        onScroll={(e) => {
          fresh.onOffset(e.nativeEvent.contentOffset.y);
          onOffset?.(e.nativeEvent.contentOffset.y);
        }}
        scrollEventThrottle={64}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={7}
        // New posts arriving above what you're reading don't push it down; at the top they slide in.
        maintainVisibleContentPosition={KEEP_PLACE}
        onEndReached={list.moreFailed || !list.posts?.length ? undefined : list.loadMore}
        onEndReachedThreshold={1.2}
        ListHeaderComponent={header || (list.failed && list.posts) ? (
          <View style={styles.item}>
            {header}
            {list.failed && list.posts ? <Text style={[styles.offline, { color: c.mutedText }]}>Couldn’t refresh. Showing what was saved.</Text> : null}
          </View>
        ) : null}
        ListFooterComponent={list.loadingMore ? <ActivityIndicator color={c.accent} style={styles.more} />
          : list.hasMore ? (
            <Pressable testID={list.moreFailed ? 'feed-retry-more' : 'feed-more'} onPress={list.loadMore} accessibilityRole="button" style={styles.retry}>
              <Text style={[styles.caughtText, { color: c.accent }]}>{list.moreFailed ? 'Couldn’t load more posts. Try again' : 'Load older posts'}</Text>
            </Pressable>
          ) : list.posts?.length ? end ?? null : null}
        ListEmptyComponent={waiting ? <PostSkeletons />
          : !list.posts ? <IllustratedEmpty art="start" title="Couldn’t load posts" detail="Check your connection, then try again." action="Try again" onAction={list.refresh} />
            : list.hasMore ? null : empty}
      />
      <NewPostsPill count={fresh.count} onPress={() => ref.current?.scrollToOffset({ offset: 0, animated: true })} />
      <PostMenu post={menuPost} onClose={() => setMenuPost(null)}
        onEdit={async (p, changes) => !!(await actions.edit(p, changes))}
        onDelete={actions.remove} onMute={actions.mute} onReport={(p, reason) => actions.report({ post: p }, reason)} />
      <PropsSheet postId={giversOf} onClose={() => setGiversOf(null)} />
    </>
  );
}

// FlatList already offsets for its header. Starting at 1 pins the second
// post and scrolls the first offscreen as its exercises expand.
const KEEP_PLACE = { minIndexForVisible: 0, autoscrollToTopThreshold: 24 };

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
  const tone = { backgroundColor: c.card };
  return (
    <View testID="feed-loading" accessible accessibilityRole="progressbar" accessibilityLabel="Loading posts" style={styles.item}>
      {[0, 1].map((i) => (
        <View key={i} style={styles.skeleton}>
          <View style={styles.skeletonHead}>
            <Skeleton width={44} height={44} radius={22} style={tone} />
            <View style={styles.skeletonText}><Skeleton width="46%" height={14} style={tone} /><Skeleton width="30%" height={12} style={tone} /></View>
          </View>
          <Skeleton width="70%" height={20} style={tone} />
          <Skeleton height={225} radius={radii.xl} style={tone} />
          <View style={styles.skeletonHead}><Skeleton width="24%" height={18} style={tone} /><Skeleton width="30%" height={18} style={tone} /></View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingBottom: spacing['2xl'] },
  item: { gap: spacing.base, paddingBottom: 8 },
  separator: { height: 1, marginTop: 4, marginBottom: 18 },
  offline: { fontFamily: type.weight.regular, fontSize: 13 },
  retry: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  more: { marginVertical: spacing.lg },
  caught: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  caughtText: { fontFamily: type.weight.medium, fontSize: 13 },
  skeleton: { gap: spacing.md, paddingBottom: spacing.lg },
  skeletonHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  skeletonText: { flex: 1, gap: spacing.sm },
});
