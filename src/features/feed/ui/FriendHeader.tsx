import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/src/components/ui/Avatar';
import { useArenaBoard } from '@/src/features/arena/data';
import { formatScore } from '@/src/features/arena/model';
import { displayName } from '@/src/features/friends/model';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { ArenaBoardKind } from '@/src/lib/api/arena';
import type { FriendUser } from '@/src/lib/api/friends';
import { radii, spacing, type } from '@/src/styles/tokens';

const since = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** The top of a friend's page: who they are and their week, as friends already see it in the Arena. */
export function FriendHeader({ friend }: { friend: FriendUser }) {
  const c = useThemeColors();
  return (
    <View testID="friend-header" style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.who}>
        <Avatar uri={friend.avatar_url || null} name={friend.name || friend.username} size={64} />
        <View style={styles.text}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>{displayName(friend)}</Text>
          {friend.name ? <Text style={[styles.sub, { color: c.mutedText }]} numberOfLines={1}>@{friend.username}</Text> : null}
          {friend.since ? <Text style={[styles.sub, { color: c.mutedText }]}>Friends since {since(friend.since)}</Text> : null}
        </View>
      </View>
      <Text style={[styles.eyebrow, { color: c.mutedText }]}>THIS WEEK</Text>
      <View style={styles.stats}>
        <Week kind="grit" label="Grit" id={friend.id} />
        <Week kind="stride" label="Stride" id={friend.id} />
        <Week kind="ride" label="Ride" id={friend.id} />
      </View>
    </View>
  );
}

function Week({ kind, label, id }: { kind: ArenaBoardKind; label: string; id: string }) {
  const c = useThemeColors();
  const { data } = useArenaBoard(kind, 'friends', 'week');
  // Not on the board = nothing this week; no board yet = unknown, never a 0.
  const score = data ? formatScore(kind, data.rows.find((r) => r.user.id === id)?.score ?? 0) : null;
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${score ? `${score.value} ${score.unit}` : 'unknown'}`}>
      <Text style={[styles.value, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit>{score?.value ?? '—'}</Text>
      <Text style={[styles.sub, { color: c.mutedText }]}>{label}{score && score.unit.toLowerCase() !== label.toLowerCase() ? ` · ${score.unit}` : ''}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii['2xl'], borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md, marginBottom: spacing.base },
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: type.weight.extrabold, fontSize: 22, letterSpacing: -0.4 },
  sub: { fontFamily: type.weight.regular, fontSize: 13, lineHeight: 18 },
  eyebrow: { fontFamily: type.weight.bold, fontSize: 12, letterSpacing: 1 },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, gap: 2 },
  value: { fontFamily: type.weight.extrabold, fontSize: 22, fontVariant: ['tabular-nums'] },
});
