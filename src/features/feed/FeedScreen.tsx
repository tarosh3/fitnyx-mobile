import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';

import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { PageHeader } from '@/src/components/ui/PageHeader';
import { Screen } from '@/src/components/ui/Screen';
import { useAuth } from '@/src/providers/AuthProvider';
import { spacing } from '@/src/styles/tokens';
import { useUserPosts } from './data';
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
  return (
    <Screen scroll={false} contentContainerStyle={styles.content}>
      <PageHeader title={own ? 'Your posts' : 'Posts'} backTo="/" />
      <PostListView list={list} empty={<IllustratedEmpty art={own ? 'feedFirstPost' : 'feedNothingYet'} title={own ? 'Nothing posted yet' : 'No posts yet'}
        detail={own ? 'Share a workout or a Roam from the Feed, or from its summary.' : undefined} />} />
    </Screen>
  );
}

const styles = StyleSheet.create({ content: { paddingBottom: 0, gap: spacing.md } });
