import { Lock, MessageCircle, MoreHorizontal, Trophy } from 'lucide-react-native';
import React, { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post, PostAuthor } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { displayName, isLongCaption, postAge, postHighlight } from '../model';
import { FeedAvatar } from './FeedAvatar';
import { PostHero } from './PostHero';
import { PropsButton } from './PropsButton';
import { PropsFaces } from './PropsFaces';

/** What a card can do. Keep the object the same between renders: cards redraw only when their post changes. */
export interface PostCardActions {
  /** Left out on the post's own page. */
  open?: (post: Post) => void;
  props: (post: Post) => void;
  doubleTap: (post: Post) => void;
  givers: (post: Post) => void;
  menu: (post: Post) => void;
  comment: (post: Post) => void;
  /** Their posts. Left out where the list is already theirs. */
  author?: (author: PostAuthor) => void;
}

/**
 * One post shows the author and caption, activity cover, reactions and latest reply. `full` = the post's own
 * page (whole caption, every exercise, no comment preview).
 */
export const PostCard = memo(function PostCard({ post, me, on, full }: { post: Post; me: PostAuthor | null; on: PostCardActions; full?: boolean }) {
  const c = useThemeColors();
  const [expanded, setExpanded] = useState(false);
  const open = on.open && (() => on.open?.(post));
  const highlight = postHighlight(post);
  const { width, fontScale } = useWindowDimensions();
  const stack = width < 350 || fontScale > 1.25 || (highlight?.length ?? 0) > 16;
  const latest = post.preview_comments[post.preview_comments.length - 1];
  const long = isLongCaption(post.caption);
  const badge = highlight ? (
    <View style={[styles.highlight, stack && styles.stackedBadge, { backgroundColor: post.pr_count ? c.progress.recordSoft : c.accentSoft }]}>
      {post.pr_count ? <Trophy size={14} color={c.progress.record} /> : null}
      <Text numberOfLines={2} maxFontSizeMultiplier={1.25} style={[styles.badge, { color: post.pr_count ? c.progress.record : c.accent }]}>{highlight}</Text>
    </View>
  ) : null;
  return (
    <View testID={`post-${post.id}`} style={styles.card}>
      <View style={styles.head}>
        <Pressable testID={`post-author-${post.id}`} style={styles.author} onPress={on.author ? () => on.author?.(post.author) : open} disabled={!on.author && !open}
          accessibilityRole="button" accessibilityHint={on.author ? 'Shows their posts' : undefined}>
          <FeedAvatar author={post.author} size={42} />
          <View style={styles.who}>
            <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{post.mine ? 'You' : displayName(post.author)}</Text>
            <View style={styles.metaRow}>
              <Text style={[styles.meta, { color: c.mutedText }]}>{postAge(post.created_at)}</Text>
              {post.visibility === 'only_me' ? (
                <>
                  <Lock size={12} color={c.mutedText} />
                  <Text style={[styles.meta, { color: c.mutedText }]}>Only you</Text>
                </>
              ) : null}
            </View>
          </View>
        </Pressable>
        {!stack && badge}
        <Pressable testID={`post-menu-${post.id}`} onPress={() => on.menu(post)} hitSlop={6} accessibilityRole="button" accessibilityLabel="Post options" style={styles.menu}>
          <MoreHorizontal size={22} color={c.mutedText} />
        </Pressable>
      </View>

      {stack && badge}
      {post.caption ? (
        <Pressable onPress={open} disabled={!open} accessibilityRole={open ? 'button' : undefined} style={styles.copy}>
          <Text style={[styles.caption, { color: c.text }]} numberOfLines={!full && !expanded && long ? 3 : undefined}>{post.caption}</Text>
        </Pressable>
      ) : null}
      {!full && long ? (
        <Pressable testID={`post-caption-${post.id}`} onPress={() => setExpanded(!expanded)} accessibilityRole="button"
          accessibilityState={{ expanded }} hitSlop={6} style={styles.readMore}>
          <Text style={[styles.more, { color: c.accent }]}>{expanded ? 'Show less' : 'Read more'}</Text>
        </Pressable>
      ) : null}

      <PostHero post={post} onOpen={open} onDoubleTap={() => on.doubleTap(post)} full={full} />

      <View style={styles.actions}>
        <PropsButton testID={`post-props-${post.id}`} given={post.gave_props} count={post.props_count} onPress={() => on.props(post)} />
        <Pressable testID={`post-comment-${post.id}`} onPress={() => on.comment(post)} hitSlop={4} accessibilityRole="button"
          accessibilityLabel={post.comment_count ? `${post.comment_count} comments. Add a comment` : 'Add a comment'}
          style={({ pressed }) => [styles.commentBtn, pressed && styles.pressed]}>
          <MessageCircle size={21} color={c.text} />
          <Text maxFontSizeMultiplier={1.2} adjustsFontSizeToFit style={[styles.actionText, { color: c.text }]} numberOfLines={1}>
            {post.comment_count === 1 ? '1 Comment' : post.comment_count ? `${post.comment_count} Comments` : 'Comment'}
          </Text>
        </Pressable>
        <PropsFaces post={post} me={me} onPress={() => on.givers(post)} />
      </View>

      {!full && latest ? (
        <Pressable onPress={open} style={styles.preview} accessibilityRole="button" accessibilityHint="Opens comments" hitSlop={{ bottom: 6 }}>
          <Text numberOfLines={2} style={[styles.commentText, { color: c.mutedText }]}>
            <Text style={[styles.commentWho, { color: c.text }]}>{latest.author.id === me?.id ? 'You' : displayName(latest.author)}  </Text>{latest.body}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { gap: 12 },
  highlight: { maxWidth: '39%', flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radii.sm, paddingHorizontal: 8, paddingVertical: 6 },
  stackedBadge: { maxWidth: '100%', alignSelf: 'flex-start' },
  badge: { flexShrink: 1, fontFamily: type.weight.bold, fontSize: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  author: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  who: { flex: 1, gap: 2 },
  name: { fontFamily: type.weight.bold, fontSize: 16, letterSpacing: -0.25 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  meta: { flexShrink: 1, fontFamily: type.weight.medium, fontSize: 13 },
  menu: { width: 44, height: 44, marginRight: -spacing.sm, alignItems: 'center', justifyContent: 'center' },
  copy: { marginTop: -2 },
  caption: { fontFamily: type.weight.regular, fontSize: 16, lineHeight: 23 },
  readMore: { alignSelf: 'flex-start', marginTop: -8, paddingVertical: 5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: -6, marginBottom: -6 },
  pressed: { opacity: 0.75 },
  commentBtn: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  actionText: { flexShrink: 1, fontFamily: type.weight.semibold, fontSize: 14, fontVariant: ['tabular-nums'] },
  preview: { minHeight: 30, marginTop: -5, paddingBottom: 6 },
  more: { fontFamily: type.weight.medium, fontSize: 13 },
  commentText: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20, paddingTop: 2 },
  commentWho: { fontFamily: type.weight.semibold },
});
