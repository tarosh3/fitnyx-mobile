import { useRouter } from 'expo-router';
import { ArrowRight, UsersRound } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/src/components/ui/Avatar';
import { displayName } from '@/src/features/friends/model';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { SquadState } from '@/src/lib/api/squads';
import { radii, spacing, type } from '@/src/styles/tokens';
import { squadStatus } from '../model';

/** Something is going on: an invitation to answer, or a squad counting on you. Decides the card's place on Home. */
export const squadIsActive = (s: SquadState | null) => !!s && (!!s.squad || s.invites.length > 0);

/** Home: an invitation, this week's squad goal, or (no squad yet) what squads are. Always opens /squads. */
export function SquadHomeCard({ state, today }: { state: SquadState; today: string }) {
  const c = useThemeColors();
  const router = useRouter();
  const { squad, invites } = state;
  const invite = invites[0];
  const status = squad ? squadStatus(squad, today) : null;
  const eyebrow = invite && !squad ? 'SQUAD INVITE' : squad ? `SQUAD · ${squad.name.toUpperCase()}` : 'SQUADS';
  const title = invite && !squad ? `Join ${invite.name}?` : status?.title ?? 'One goal, together';
  const line = invite && !squad ? `${displayName(invite.from)} wants you in their squad.` : status?.line ?? 'Team up with friends. The week counts when everyone does their part.';
  const cta = invite && !squad ? 'Answer' : squad ? 'Open squad' : 'Start a squad';
  return (
    <Pressable testID="home-squad" onPress={() => router.push('/squads' as never)} accessibilityRole="button" accessibilityLabel={`${eyebrow}. ${title}. ${line}`}
      style={({ pressed }) => [styles.card, { backgroundColor: c.card, borderColor: invite && !squad ? c.primary : c.border }, pressed && styles.pressed]}>
      <View style={styles.top}>
        <UsersRound size={17} color={c.accent} />
        <Text style={[styles.eyebrow, { color: c.accent }]} numberOfLines={1}>{eyebrow}</Text>
      </View>
      <Text style={[styles.title, { color: c.text }]}>{title}</Text>
      <Text style={[styles.line, { color: c.mutedText }]}>{line}</Text>
      <View style={styles.foot}>
        {squad && squad.members.length > 1 ? (
          <View style={styles.faces}>
            {squad.members.map((m) => (
              <View key={m.user.id} style={[styles.ring, { borderColor: m.done ? c.primary : c.border }, !m.done && styles.waiting]}>
                <Avatar uri={m.user.avatar_url || null} name={m.user.name || m.user.username} size={30} />
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.cta}><Text style={[styles.ctaText, { color: c.accent }]}>{cta}</Text><ArrowRight size={16} color={c.accent} /></View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii['2xl'], borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
  pressed: { opacity: 0.85 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrow: { flexShrink: 1, fontFamily: type.weight.bold, fontSize: 12, letterSpacing: 1 },
  title: { fontFamily: type.weight.semibold, fontSize: 19, lineHeight: 25 },
  line: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20 },
  foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  faces: { flexDirection: 'row', gap: 6 },
  ring: { borderWidth: 2, borderRadius: 20, padding: 2 },
  waiting: { opacity: 0.55 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto', minHeight: 32 },
  ctaText: { fontFamily: type.weight.semibold, fontSize: 14 },
});
