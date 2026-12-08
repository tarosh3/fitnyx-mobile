import { Lock, MessageCircle, MoreHorizontal, Trophy } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/src/components/ui/Avatar';
import { sinceLabel } from '@/src/features/notifications/model';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { displayName, kindLabel, postHighlight, postStats, postTitle } from '../model';
import { PostHero } from './PostHero';
import { PropsButton } from './PropsButton';

/**
 * One post: who and when, the title, what's notable, the picture (route or
 * top lifts), three numbers, props and comments. `full` = the post's own page
 * (whole caption, no comment preview).
 */
export function PostCard({ post, onOpen, onProps, onDoubleTap, onMenu, onComment, full }: {
  post: Post; onOpen?: () => void; onProps: () => void; onDoubleTap: () => void; onMenu: () => void; onComment?: () => void; full?: boolean;
}) {
  const c = useThemeColors();
  const [expanded, setExpanded] = useState(false);
  const highlight = postHighlight(post);
  const stats = postStats(post);
  const title = postTitle(post);
  return (
    <View testID={`post-${post.id}`} style={[styles.card, { backgroundColor: c.card }]}>
      <View style={styles.head}>
        <Avatar uri={post.author.avatar_url || null} name={post.author.name || post.author.username} size={40} />
        <Pressable style={styles.who} onPress={onOpen} disabled={!onOpen} accessibilityRole={onOpen ? 'button' : undefined}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{post.mine ? 'You' : displayName(post.author)}</Text>
          <View style={styles.metaRow}>
            <Text style={[styles.meta, { color: c.mutedText }]}>{sinceLabel(post.created_at)} · {kindLabel(post)}</Text>
            {post.visibility === 'only_me' ? <Lock size={12} color={c.mutedText} accessibilityLabel="Only you can see this" /> : null}
          </View>
        </Pressable>
        <Pressable testID={`post-menu-${post.id}`} onPress={onMenu} hitSlop={10} accessibilityRole="button" accessibilityLabel="Post options" style={styles.menu}>
          <MoreHorizontal size={22} color={c.mutedText} />
        </Pressable>
      </View>

      <Pressable onPress={onOpen} disabled={!onOpen} style={styles.copy}>
        <Text style={[styles.title, { color: c.text }]}>{title}</Text>
        {post.caption ? (
          <Text style={[styles.caption, { color: c.text }]} numberOfLines={full || expanded ? undefined : 3}
            onPress={full ? undefined : () => setExpanded(true)}>{post.caption}</Text>
        ) : null}
      </Pressable>

      {highlight ? (
        <View style={[styles.chip, { backgroundColor: c.accentSoft }]}>
          <Trophy size={14} color={c.accent} />
          <Text style={[styles.chipText, { color: c.accent }]}>{highlight}</Text>
        </View>
      ) : null}

      <PostHero post={post} onOpen={onOpen} onDoubleTap={onDoubleTap} />

      <View style={styles.stats}>
        {stats.map((s) => (
          <View key={s.label} style={styles.stat}>
            <Text style={[styles.statValue, { color: c.text }]} numberOfLines={1}>{s.value}</Text>
            <Text style={[styles.statLabel, { color: c.mutedText }]}>{s.label}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.actions, { borderTopColor: c.border }]}>
        <PropsButton testID={`post-props-${post.id}`} given={post.gave_props} count={post.props_count} onPress={onProps} />
        <Pressable testID={`post-comment-${post.id}`} onPress={onComment ?? onOpen} hitSlop={6} accessibilityRole="button"
          accessibilityLabel={post.comment_count ? `${post.comment_count} comments. Add a comment` : 'Add a comment'} style={styles.commentBtn}>
          <MessageCircle size={20} color={c.mutedText} />
          <Text style={[styles.actionText, { color: c.text }]}>{post.comment_count ? `${post.comment_count}` : 'Comment'}</Text>
        </Pressable>
      </View>

      {!full && post.preview_comments.length ? (
        <Pressable onPress={onOpen} style={styles.preview} accessibilityRole="button" accessibilityLabel="Open comments">
          {post.comment_count > post.preview_comments.length ? (
            <Text style={[styles.more, { color: c.mutedText }]}>View all {post.comment_count} comments</Text>
          ) : null}
          {post.preview_comments.map((cm) => (
            <Text key={cm.id} style={[styles.comment, { color: c.text }]} numberOfLines={2}>
              <Text style={styles.commentWho}>{displayName(cm.author)} </Text>{cm.body}
            </Text>
          ))}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii['2xl'], padding: spacing.base, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  who: { flex: 1, gap: 2 },
  name: { fontFamily: type.weight.semibold, fontSize: 15 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  meta: { fontFamily: type.weight.regular, fontSize: 13 },
  menu: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  copy: { gap: spacing.xs },
  title: { fontFamily: type.weight.bold, fontSize: 18, lineHeight: 24 },
  caption: { fontFamily: type.weight.regular, fontSize: 15, lineHeight: 21 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radii.pill },
  chipText: { fontFamily: type.weight.semibold, fontSize: 13 },
  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, gap: 2 },
  statValue: { fontFamily: type.weight.bold, fontSize: 17, fontVariant: ['tabular-nums'] },
  statLabel: { fontFamily: type.weight.regular, fontSize: 12 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, marginHorizontal: -spacing.xs },
  commentBtn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 36, paddingHorizontal: spacing.md },
  actionText: { fontFamily: type.weight.semibold, fontSize: 14 },
  preview: { gap: spacing.xs },
  more: { fontFamily: type.weight.medium, fontSize: 13 },
  comment: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20 },
  commentWho: { fontFamily: type.weight.semibold },
});
