import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { bottomNavClearance } from '@/src/components/navigation/bottomNavLayout';
import { PageHeader } from '@/src/components/ui/PageHeader';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { useAuth } from '@/src/providers/AuthProvider';
import { useOverlayInset } from '@/src/providers/WorkoutOverlayProvider';
import { spacing } from '@/src/styles/tokens';
import { useFriends } from '@/src/features/friends/data';
import { useUserPosts } from './data';
import { displayName } from './model';
import { FriendHeader } from './ui/FriendHeader';
import { PostListView } from './ui/PostListView';

/** One person's posts with `?user_id=` (`me` = your own). The friends feed itself is Home's Feed tab. */
export function FeedScreen() {
  const params = useLocalSearchParams<{ user_id?: string }>();
  const { user } = useAuth();
  const authorId = params.user_id === 'me' ? user?.id ?? null : params.user_id ?? null;
  return authorId ? <AuthorPosts key={authorId} authorId={authorId} own={authorId === user?.id} /> : <OpenFeedTab />;
}

/** `/feed` (old links, notifications): Home's Feed tab, with nothing left underneath. */
function OpenFeedTab() {
  const router = useRouter();
  useEffect(() => {
    if (router.canDismiss()) router.dismissAll();
    router.replace({ pathname: '/', params: { tab: 'feed' } });
  }, [router]);
  return null;
}

function AuthorPosts({ authorId, own }: { authorId: string; own: boolean }) {
  const list = useUserPosts(authorId);
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const workoutInset = useOverlayInset();
  const friend = useFriends().data?.friends.find((f) => f.id === authorId);
  const author = friend ?? list.posts?.[0]?.author;
  return (
    // Not `Screen`: it keeps its content above the dock, and this list runs behind it.
    <View style={[styles.page, { backgroundColor: c.background, paddingTop: insets.top + 24 }]}>
      <PageHeader title={own ? 'Your posts' : author ? displayName(author) : 'Posts'} backTo="/" />
      <View style={styles.list}>
        <PostListView oneAuthor list={list} header={friend ? <FriendHeader friend={friend} /> : null}
          contentStyle={{ paddingTop: spacing.base, paddingBottom: bottomNavClearance(insets.bottom) + spacing['2xl'] + workoutInset }}
          empty={<IllustratedEmpty art={own ? 'feedFirstPost' : 'feedNothingYet'} title={own ? 'Nothing posted yet' : 'No posts yet'}
            detail={own ? 'Share a workout or a Roam from the Feed, or from its summary.' : undefined} />} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: spacing.base },
  list: { flex: 1, marginTop: -14 }, // posts slide right under the header's line
});
