import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IllustratedEmpty } from '@/src/components/art/Illustration';
import { BrandLoader } from '@/src/components/ui/BrandLoader';
import { PageHeader } from '@/src/components/ui/PageHeader';
import { Screen } from '@/src/components/ui/Screen';
import { Empty } from '@/src/features/progress/ui/bits';
import { useToastLift } from '@/src/features/workouts/ui/Toast';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { PostComment } from '@/src/lib/api/posts';
import { spacing, type } from '@/src/styles/tokens';
import { usePostActions } from './actions';
import { useCommentActions } from './comments';
import { useComments, useMe, usePost } from './data';
import { CommentComposer, CommentRow, QuickReplies } from './ui/Comments';
import { PostCard } from './ui/PostCard';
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

  const send = async (body: string) => {
    if (await talk.send(body)) {
      setText('');
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    }
  };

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
      <View style={styles.flex}>
        {!post && postFailed ? (
          <IllustratedEmpty art="start" title="Couldn’t load this post" detail="Check your connection, then try again."
            action="Try again" onAction={() => { refresh(); refreshComments(); }} />
        ) : !post ? <BrandLoader style={styles.spinner} color={c.accent} /> : (
          <ScrollView ref={scrollRef} style={styles.flex} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <PostCard full post={post} onProps={() => actions.toggleProps(post)} onDoubleTap={() => actions.giveProps(post)}
              onMenu={() => setMenuOpen(true)} onComment={() => inputRef.current?.focus()} />
            {post.props_count > 0 ? (
              <Pressable testID="post-props-list" onPress={() => setPropsOpen(true)} accessibilityRole="button" hitSlop={6}>
                <Text style={[styles.propsLine, { color: c.accent }]}>See who gave props ({post.props_count})</Text>
              </Pressable>
            ) : null}
            <Text style={[styles.section, { color: c.text }]}>Comments</Text>
            {comments == null ? (failed ? <Text style={[styles.muted, { color: c.mutedText }]}>Comments need a connection.</Text> : null)
              : comments.length === 0 ? <Text style={[styles.muted, { color: c.mutedText }]}>No comments yet. Say something nice.</Text>
                : comments.map((cm) => (
                  <CommentRow key={cm.id} comment={cm} mine={cm.author.id === me?.id} queued={talk.queued.has(cm.id)}
                    onLongPress={() => setCommentMenu(cm)} />
                ))}
          </ScrollView>
        )}
        {post ? (
          <View onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
            style={[styles.bar, { borderTopColor: c.border, backgroundColor: c.background, paddingBottom: Math.max(keyboard, insets.bottom) + spacing.sm }]}>
            <QuickReplies onPick={send} disabled={talk.sending} />
            <CommentComposer ref={inputRef} value={text} onChange={setText} onSend={() => send(text)} sending={talk.sending} />
          </View>
        ) : null}
      </View>

      <PostMenu post={menuOpen ? post : null} onClose={() => setMenuOpen(false)}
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
        onReport={(p, reason) => actions.report({ post: p }, reason)} />
      {post ? <PropsSheet postId={post.id} visible={propsOpen} onClose={() => setPropsOpen(false)} /> : null}
      <CommentMenu comment={commentMenu} onClose={() => setCommentMenu(null)}
        canDelete={!!commentMenu && (commentMenu.author.id === me?.id || !!post?.mine)}
        canReport={!!commentMenu && commentMenu.author.id !== me?.id && !talk.queued.has(commentMenu.id)}
        onDelete={talk.remove} onReport={talk.report} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 0, gap: spacing.md, flex: 1 },
  flex: { flex: 1 },
  spinner: { marginTop: spacing.xl },
  scroll: { gap: spacing.md, paddingBottom: spacing.xl },
  propsLine: { fontFamily: type.weight.semibold, fontSize: 14 },
  section: { fontFamily: type.weight.bold, fontSize: 17, marginTop: spacing.sm },
  muted: { fontFamily: type.weight.regular, fontSize: 14 },
  bar: { gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
});
