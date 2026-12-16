import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/src/components/ui/Avatar';
import { Button } from '@/src/features/workouts/ui/Chrome';
import { displayName } from '@/src/features/friends/model';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { SquadInvite } from '@/src/lib/api/squads';
import { radii, spacing, type } from '@/src/styles/tokens';
import { plural } from '../model';

/** An invitation waiting for an answer. */
export function InviteCard({ invite, busy, disabled, onAccept, onDecline }: {
  invite: SquadInvite; busy: 'accept' | 'decline' | null; disabled: boolean; onAccept: () => void; onDecline: () => void;
}) {
  const c = useThemeColors();
  return (
    <View testID={`squad-invite-${invite.squad_id}`} style={[styles.card, { backgroundColor: c.card, borderColor: c.primary }]}>
      <View style={styles.head}>
        <Avatar uri={invite.from.avatar_url || null} name={invite.from.name || invite.from.username} size={44} />
        <View style={styles.text}>
          <Text style={[styles.title, { color: c.text }]}>{invite.name}</Text>
          <Text style={[styles.sub, { color: c.mutedText }]}>{displayName(invite.from)} invited you · {plural(invite.goal_days, 'day')} each, every week</Text>
        </View>
      </View>
      <View style={styles.buttons}>
        <Button testID="squad-decline" title="Decline" variant="secondary" loading={busy === 'decline'} disabled={disabled} onPress={onDecline} style={styles.button} />
        <Button testID="squad-accept" title="Join" loading={busy === 'accept'} disabled={disabled} onPress={onAccept} style={styles.button} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, borderWidth: 1, padding: spacing.base, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: type.weight.bold, fontSize: 17 },
  sub: { fontFamily: type.weight.regular, fontSize: 13, lineHeight: 19 },
  buttons: { flexDirection: 'row', gap: spacing.sm },
  button: { minHeight: 48 },
});
