import { useRouter } from 'expo-router';
import { ArrowRight, Flame, Newspaper } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/src/components/ui/Avatar';
import { sinceLabel } from '@/src/features/notifications/model';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Post } from '@/src/lib/api/posts';
import { radii, spacing, type } from '@/src/styles/tokens';
import { useFeed, useFeedSeen } from '../data';
import { useSocialFeed } from '../flag';
import { displayName, hasUnseen, kindLabel, postStats, postTitle } from '../model';

/** Home's one read of the feed, shared by the header button and the strip. */
export function useHomeFeed() {
  const on = useSocialFeed();
  const feed = useFeed(on);
  const { seenAt } = useFeedSeen();
  const posts = on ? feed.posts : null;
  return { on, posts, unseen: !!posts && seenAt !== undefined && hasUnseen(posts, seenAt) };
}

/** Home header: opens the feed; a dot when friends posted since the last look. */
export function FeedButton({ unseen }: { unseen: boolean }) {
  const c = useThemeColors();
  const router = useRouter();
  return (
    <Pressable testID="home-feed" onPress={() => router.push('/feed')} hitSlop={8} accessibilityRole="button"
      accessibilityLabel={unseen ? 'Feed, new posts' : 'Feed'}
      style={({ pressed }) => [styles.button, { backgroundColor: c.card }, pressed && styles.pressed]}>
      <Newspaper size={20} color={c.text} strokeWidth={1.9} />
      {unseen ? <View testID="home-feed-dot" style={[styles.dot, { backgroundColor: c.primary, borderColor: c.background }]} /> : null}
    </Pressable>
  );
}

/** Home: friends' newest posts (up to 3), each opening its post; nothing until a friend has posted. */
export function FriendsFeedStrip({ posts }: { posts: Post[] | null }) {
  const c = useThemeColors();
  const router = useRouter();
  const theirs = (posts ?? []).filter((p) => !p.mine).slice(0, 3);
  if (!theirs.length) return null;
  return (
    <View testID="home-feed-strip" style={[styles.card, { backgroundColor: c.card }]}>
      <Text style={[styles.heading, { color: c.text }]}>From your friends</Text>
      {theirs.map((p) => {
        const first = postStats(p)[0];
        return (
          <Pressable key={p.id} testID={`home-feed-${p.id}`} onPress={() => router.push(`/post/${p.id}`)} accessibilityRole="button"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <Avatar uri={p.author.avatar_url || null} name={p.author.name || p.author.username} size={36} />
            <View style={styles.rowText}>
              <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>{displayName(p.author)} · {postTitle(p)}</Text>
              <Text style={[styles.meta, { color: c.mutedText }]} numberOfLines={1}>
                {kindLabel(p)}{first ? ` · ${first.value}` : ''} · {sinceLabel(p.created_at)}
              </Text>
            </View>
            {p.props_count ? (
              <View style={styles.props}>
                <Flame size={14} color={p.gave_props ? c.accent : c.mutedText} fill={p.gave_props ? c.accent : 'transparent'} />
                <Text style={[styles.meta, { color: c.mutedText }]}>{p.props_count}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
      <Pressable testID="home-feed-open" onPress={() => router.push('/feed')} accessibilityRole="button" style={styles.cta}>
        <Text style={[styles.ctaText, { color: c.accent }]}>Open feed</Text>
        <ArrowRight size={16} color={c.accent} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  dot: { position: 'absolute', top: 6, right: 6, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  card: { borderRadius: radii['2xl'], padding: spacing.lg, gap: spacing.md },
  heading: { fontFamily: type.weight.semibold, fontSize: 21 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  rowText: { flex: 1, gap: 2 },
  title: { fontFamily: type.weight.semibold, fontSize: 15 },
  meta: { fontFamily: type.weight.regular, fontSize: 13 },
  props: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 32 },
  ctaText: { fontFamily: type.weight.semibold, fontSize: 14 },
});
