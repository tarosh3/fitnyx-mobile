import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { BrandLoader } from '@/src/components/ui/BrandLoader';
import { PageHeader } from '@/src/components/ui/PageHeader';
import { Screen } from '@/src/components/ui/Screen';
import { Skeleton } from '@/src/components/ui/Skeleton';
import { Empty } from '@/src/features/progress/ui/bits';
import { useToastLift } from '@/src/features/workouts/ui/Toast';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { PostComment } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { usePostActions } from './actions';
import { useCommentActions } from './comments';
import { useComments, useMe, usePost } from './data';
import { commentKey } from './live';
import { CommentComposer, CommentRow, QuickReplies } from './ui/Comments';
import { PostCard, type PostCardActions } from './ui/PostCard';
import { PostMenu } from './ui/PostMenu';
import { CommentMenu, PropsSheet } from './ui/PostSheets';

/** One post with all its comments (`/post/<id>`, `?comment=1` opens the keyboard). */
export function PostScreen() {
  const c = useThemeColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, comment } = useLocalSearchParams<{ id: string; comment?: string }>();
  const me = useMe();
  const { post, notFound, failed: postFailed, refresh } = usePost(id);
  const { comments, setComments, failed, refresh: refreshComments } = useComments(id, me);
  const actions = usePostActions();
  const { toggleProps, giveProps } = actions;
  const talk = useCommentActions(post, me, setComments);
  const [text, setText] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [commentMenu, setCommentMenu] = useState<PostComment | null>(null);
  const inputRef = useRef<TextInput>(null);
  const scrollRef = useRef<ScrollView>(null);
  // The composer sits on the keyboard: pad by what it covers (edge-to-edge Android doesn't resize the window).
  // Not `height`: on Android it leaves out the gesture bar under the keyboard (312 of 336 pt on a Pixel 7).
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const covered = (screenY: number) => Math.max(0, Dimensions.get('screen').height - screenY);
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setKeyboard(covered(e.endCoordinates.screenY)));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  // Quick replies + composer are taller than an action bar: keep toasts above them.
  const [barHeight, setBarHeight] = useState(0);
  useToastLift(barHeight && !keyboard ? barHeight - insets.bottom : 0);

  useEffect(() => {
    if (comment && post) setTimeout(() => inputRef.current?.focus(), 300);
  }, [comment, post?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toEnd = () => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
  // It shows at once, so the box empties at once too; refused, the words come back (unless new ones are there).
  const sendTyped = async () => {
    const body = text;
    setText('');
    toEnd();
    if (!(await talk.send(body))) setText((now) => now || body);
  };
  const sendReply = (body: string) => {
    toEnd();
    talk.send(body);
  };

  const [refreshing, setRefreshing] = useState(false);
  const pull = async () => {
    setRefreshing(true);
    await Promise.all([refresh(), refreshComments()]);
    setRefreshing(false);
  };
  // Reported from here: the sheet says thanks first, then the page closes.
  const [reported, setReported] = useState(false);

  const on = useMemo<PostCardActions>(() => ({
    props: toggleProps,
    doubleTap: giveProps,
    givers: () => setPropsOpen(true),
    menu: () => setMenuOpen(true),
    comment: () => inputRef.current?.focus(),
    author: (a) => router.push(`/feed?user_id=${a.id === me?.id ? 'me' : a.id}`),
  }), [giveProps, me?.id, router, toggleProps]);

  if (notFound) {
    return (
      <Screen scroll={false} contentContainerStyle={styles.content}>
        <PageHeader title="Post" backTo="/feed" />
        <Empty testID="post-gone" text="This post isn’t available any more." />
      </Screen>
    );
  }

  return (
    <Screen scroll={false} contentContainerStyle={styles.content}>
      <PageHeader title="Post" backTo="/feed" />
      <View style={styles.body}>
        {!post && postFailed ? (
          <IllustratedEmpty art="start" title="Couldn’t load this post" detail="Check your connection, then try again."
            action="Try again" onAction={() => { refresh(); refreshComments(); }} />
        ) : !post ? <BrandLoader style={styles.spinner} color={c.accent} /> : (
          <ScrollView ref={scrollRef} style={styles.page} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} tintColor={c.primary} colors={[c.primary]} />}>
            <PostCard full post={post} me={me} on={on} />
            <Text style={[styles.section, { color: c.text }]}>Comments</Text>
            {comments == null ? (failed ? <Text style={[styles.muted, { color: c.mutedText }]}>Comments need a connection.</Text>
              : <CommentSkeletons count={Math.min(3, post.comment_count)} />)
              : comments.length === 0 ? <Text style={[styles.muted, { color: c.mutedText }]}>No comments yet. Say something nice.</Text>
                : comments.map((cm) => (
                  <CommentRow key={commentKey(cm)} comment={cm} mine={cm.author.id === me?.id} queued={talk.queued.has(cm.id)} sending={talk.sending.has(cm.id)}
                    onLongPress={() => setCommentMenu(cm)} />
                ))}
          </ScrollView>
        )}
        {post ? (
          <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
            style={[styles.bar, { borderTopColor: c.border, backgroundColor: c.background, paddingBottom: Math.max(keyboard, insets.bottom) + spacing.sm }]}>
            <QuickReplies onPick={sendReply} />
            <CommentComposer ref={inputRef} value={text} onChange={setText} onSend={sendTyped} />
          </View>
        ) : null}
      </View>

      <PostMenu post={menuOpen ? post : null} onClose={() => {
        setMenuOpen(false);
        if (reported) router.back();
      }}
        onEdit={async (p, changes) => !!(await actions.edit(p, changes))}
        onDelete={async (p) => {
          const ok = await actions.remove(p);
          if (ok) router.back();
          return ok;
        }}
        onMute={async (p) => {
          const ok = await actions.mute(p);
          if (ok) router.back();
          return ok;
        }}
        onReport={async (p, reason) => {
          const ok = await actions.report({ post: p }, reason);
          if (ok) setReported(true);
          return ok;
        }} />
      <PropsSheet postId={propsOpen && post ? post.id : null} onClose={() => setPropsOpen(false)} />
      <CommentMenu comment={commentMenu} onClose={() => setCommentMenu(null)}
        canDelete={!!commentMenu && (commentMenu.author.id === me?.id || !!post?.mine)}
        canReport={!!commentMenu && commentMenu.author.id !== me?.id && !talk.queued.has(commentMenu.id)}
        onDelete={talk.remove} onReport={talk.report} />
    </Screen>
  );
}

function CommentSkeletons({ count }: { count: number }) {
  const c = useThemeColors();
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.waiting}>
          <Skeleton width={32} height={32} radius={16} style={{ backgroundColor: c.card }} />
          <Skeleton width={i % 2 ? '50%' : '66%'} height={56} radius={radii.lg} style={{ backgroundColor: c.card }} />
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 0, flex: 1 },
  body: { flex: 1, marginTop: -14 }, // the post slides right under the header's line
  flex: { flex: 1 },
  // Wider than the column by what the Props button hangs out: a ScrollView cuts off what's outside it.
  page: { flex: 1, marginHorizontal: -spacing.sm },
  spinner: { marginTop: spacing.xl },
  scroll: { gap: spacing.md, paddingHorizontal: spacing.sm, paddingTop: spacing.base, paddingBottom: spacing.xl },
  waiting: { flexDirection: 'row', gap: spacing.sm },
  section: { fontFamily: type.weight.bold, fontSize: 17, marginTop: spacing.sm },
  muted: { fontFamily: type.weight.regular, fontSize: 14 },
  bar: { gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
});
