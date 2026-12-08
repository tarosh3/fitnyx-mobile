import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BrandLoader } from '@/src/components/ui/BrandLoader';
import { Button } from '@/src/components/ui/Button';
import { PageHeader } from '@/src/components/ui/PageHeader';
import { Screen } from '@/src/components/ui/Screen';
import { useFriends } from '@/src/features/friends/data';
import { Empty } from '@/src/features/progress/ui/bits';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { useAuth } from '@/src/providers/AuthProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { usePostActions } from './actions';
import { useFeed, useFeedSeen, useUserPosts, type PostList } from './data';
import { caughtUpIndex } from './model';
import { PostCard } from './ui/PostCard';
import { PostMenu } from './ui/PostMenu';

/** The friends feed, or one person's posts with `?user_id=` (`me` = your own). */
export function FeedScreen() {
  const params = useLocalSearchParams<{ user_id?: string }>();
  const { user } = useAuth();
  const authorId = params.user_id === 'me' ? user?.id ?? null : params.user_id ?? null;
  return authorId ? <AuthorPosts key={authorId} authorId={authorId} own={authorId === user?.id} /> : <FriendsFeed />;
}

function AuthorPosts({ authorId, own }: { authorId: string; own: boolean }) {
  return <PostListView list={useUserPosts(authorId)} title={own ? 'Your posts' : 'Posts'} own={own} />;
}

function FriendsFeed() {
  const list = useFeed();
  const { seenAt, mark } = useFeedSeen();
  const [seenOnOpen, setSeenOnOpen] = useState<string | null | undefined>(undefined);
  // The divider marks what was new when the screen opened; leaving it moves "seen" on.
  useEffect(() => {
    if (seenOnOpen === undefined && seenAt !== undefined) setSeenOnOpen(seenAt);
  }, [seenAt, seenOnOpen]);
  useEffect(() => {
    if (list.posts?.length) mark(list.posts);
  }, [list.posts, mark]);
  const divider = list.posts && seenOnOpen !== undefined ? caughtUpIndex(list.posts, seenOnOpen) : -1;
  return <PostListView list={list} title="Feed" divider={divider} friendsFeed />;
}

function PostListView({ list, title, divider = -1, friendsFeed, own }: {
  list: PostList; title: string; divider?: number; friendsFeed?: boolean; own?: boolean;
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

  return (
    <Screen scroll={false} contentContainerStyle={styles.content}>
      <PageHeader title={title} backTo="/" />
      {!list.posts ? (
        list.loading ? <BrandLoader style={styles.spinner} color={c.accent} /> : <Empty text="The feed needs a connection the first time." />
      ) : (
        <FlatList
          testID="feed-list"
          data={list.posts}
          keyExtractor={(p) => p.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.accent} />}
          onEndReached={list.loadMore}
          onEndReachedThreshold={0.6}
          ListHeaderComponent={list.failed ? <Text style={[styles.offline, { color: c.mutedText }]}>Offline: showing what was saved.</Text> : null}
          ListFooterComponent={list.loadingMore ? <ActivityIndicator color={c.accent} style={styles.more} /> : null}
          ListEmptyComponent={friendsFeed ? <NoPosts /> : <Empty text={own ? 'Nothing posted yet. Post a Roam or a workout from its summary.' : 'No posts yet.'} />}
        />
      )}
      <PostMenu post={menuPost} onClose={() => setMenuPost(null)}
        onEdit={async (p, changes) => !!(await actions.edit(p, changes))}
        onDelete={actions.remove} onMute={actions.mute} onReport={(p, reason) => actions.report({ post: p }, reason)} />
    </Screen>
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

/** No posts: without friends the way out is finding some; with friends, posting your own. */
function NoPosts() {
  const c = useThemeColors();
  const router = useRouter();
  const friends = useFriends();
  const none = friends.data != null && friends.data.friends.length === 0;
  return (
    <View testID="feed-empty" style={[styles.empty, { backgroundColor: c.card }]}>
      <Text style={[styles.emptyTitle, { color: c.text }]}>{none ? 'Your feed is waiting for friends' : 'Quiet so far'}</Text>
      <Text style={[styles.emptyText, { color: c.mutedText }]}>
        {none ? 'Add friends to see their Roams and workouts here, and cheer them on with Props.'
          : 'When friends post a Roam or a workout, it shows up here. Post yours from its summary.'}
      </Text>
      {none ? <Button testID="feed-find-friends" title="Find friends" onPress={() => router.push('/friends?tab=find')} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 0, gap: spacing.md },
  spinner: { marginTop: spacing.xl },
  list: { gap: spacing.lg, paddingBottom: spacing['2xl'] },
  item: { gap: spacing.lg },
  offline: { fontFamily: type.weight.regular, fontSize: 13, marginBottom: spacing.sm },
  more: { marginVertical: spacing.lg },
  caught: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  caughtText: { fontFamily: type.weight.medium, fontSize: 13 },
  empty: { borderRadius: radii['2xl'], padding: spacing.lg, gap: spacing.md },
  emptyTitle: { fontFamily: type.weight.bold, fontSize: 18 },
  emptyText: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20 },
});
