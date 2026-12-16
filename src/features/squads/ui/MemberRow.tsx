import { Check, Crown, MoreHorizontal } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/src/components/ui/Avatar';
import { RowButton } from '@/src/features/friends/ui/FriendRow';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { SquadMember } from '@/src/lib/api/squads';
import { radii, spacing, type } from '@/src/styles/tokens';
import { canNudge, dayCells, memberLine, shortName } from '../model';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** One member's week: a filled day for each day trained, and a nudge while they still have days to go. */
export function MemberRow({ member, needed, goal, week, today, busy, onNudge, onMenu }: {
  member: SquadMember; needed: boolean; goal: number; week: string; today: string; busy?: boolean; onNudge: () => void; onMenu?: () => void;
}) {
  const c = useThemeColors();
  const name = member.me ? 'You' : member.user.name?.trim() || `@${member.user.username}`;
  const line = memberLine(member, goal, needed);
  return (
    <View style={[styles.row, { backgroundColor: c.card, borderColor: member.done ? c.primary : c.border }]}>
      <View style={styles.head}>
        <Avatar uri={member.user.avatar_url || null} name={member.user.name || member.user.username} size={44} />
        <View style={styles.text} accessible accessibilityLabel={`${name}${member.captain ? ', captain' : ''}. ${line}`}>
          <View style={styles.nameRow}>
            <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>{name}</Text>
            {member.captain ? <Crown size={15} color={c.accent} strokeWidth={2.2} /> : null}
          </View>
          <Text style={[styles.line, { color: member.done ? c.accent : c.mutedText }]}>{line}</Text>
        </View>
        {member.done ? (
          <View style={[styles.check, { backgroundColor: c.primary }]}><Check size={18} color={c.primaryText} strokeWidth={3} /></View>
        ) : canNudge(member, needed) ? (
          <RowButton testID={`squad-nudge-${member.user.id}`} label={member.nudged ? 'Nudged' : 'Nudge'} busy={busy}
            onPress={member.nudged ? undefined : onNudge} primary={!member.nudged} />
        ) : null}
        {onMenu ? (
          <Pressable testID={`squad-member-menu-${member.user.id}`} onPress={onMenu} hitSlop={10} style={styles.more} accessibilityRole="button" accessibilityLabel={`More for ${shortName(member)}`}>
            <MoreHorizontal size={20} color={c.mutedText} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.days} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {dayCells(member, week, today).map((cell, i) => (
          <View key={i} style={[styles.day, cell === 'done' ? { backgroundColor: c.primary, borderColor: c.primary }
            : { borderColor: cell === 'today' ? c.accent : c.border, borderStyle: cell === 'ahead' ? 'dashed' : 'solid' }]}>
            <Text allowFontScaling={false} style={[styles.dayText, { color: cell === 'done' ? c.primaryText : cell === 'today' ? c.accent : c.mutedText }]}>{LETTERS[i]}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderRadius: radii.xl, borderWidth: 1, padding: spacing.base, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontFamily: type.weight.semibold, fontSize: 16, flexShrink: 1 },
  line: { fontFamily: type.weight.medium, fontSize: 13, lineHeight: 18 },
  check: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  more: { width: 28, height: 36, alignItems: 'center', justifyContent: 'center', marginRight: -6 },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: type.weight.bold, fontSize: 13 },
});
