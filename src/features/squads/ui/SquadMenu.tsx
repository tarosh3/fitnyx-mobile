import { LogOut, Pencil } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/src/features/workouts/ui/Chrome';
import { Sheet } from '@/src/features/workouts/ui/Sheet';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Squad, SquadMember } from '@/src/lib/api/squads';
import { radii, spacing, type } from '@/src/styles/tokens';
import { shortName } from '../model';

/** What the menu is for: the squad itself, or (captain) one member. */
export type SquadMenuTarget = 'squad' | SquadMember;

/** Edit / leave the squad, or take a member out; confirmed in the same sheet (a second Modal is dropped on iOS). */
export function SquadMenu({ target, squad, captain, busy, onClose, onEdit, onLeave, onRemove }: {
  target: SquadMenuTarget | null; squad: Squad | null; captain: boolean; busy: boolean;
  onClose: () => void; onEdit: () => void;
  /** Both throw an Error with user-facing text when they fail. */
  onLeave: () => Promise<void>; onRemove: (m: SquadMember) => Promise<void>;
}) {
  const c = useThemeColors();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<SquadMenuTarget>('squad');
  useEffect(() => {
    if (!target) return;
    setShown(target);
    setConfirming(target !== 'squad'); // a member's only action is to be taken out
    setError(null);
  }, [target]);

  const member = shown === 'squad' ? null : shown;
  const alone = (squad?.members.length ?? 0) < 2;
  const act = async () => {
    try {
      await (member ? onRemove(member) : onLeave());
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const text = member ? 'They stop counting toward your goal. Finished weeks stay as they are. They aren’t told.'
    : alone ? 'You’re the only one in it, so the squad is deleted.'
    : captain ? 'The squad goes on without you, and whoever joined next becomes captain.' : 'The squad goes on without you.';
  return (
    <Sheet visible={!!target} title={member ? `Remove ${shortName(member)}?` : confirming ? 'Leave this squad?' : squad?.name ?? 'Squad'} onClose={onClose} testID="squad-menu">
      {confirming ? (
        <View style={styles.list}>
          <Text style={[styles.text, { color: c.mutedText }]}>{text}</Text>
          {error ? <Text accessibilityLiveRegion="polite" style={[styles.text, { color: c.destructive }]}>{error}</Text> : null}
          <Button testID="squad-confirm" title={member ? 'Remove' : 'Leave squad'} variant="danger" loading={busy} onPress={act} />
          <Button title="Cancel" variant="secondary" onPress={onClose} />
        </View>
      ) : (
        <View style={styles.list}>
          {captain ? (
            <Pressable testID="squad-edit" accessibilityRole="button" onPress={onEdit} style={[styles.item, { backgroundColor: c.surface }]}>
              <Pencil size={20} color={c.text} /><Text style={[styles.label, { color: c.text }]}>Edit name and goal</Text>
            </Pressable>
          ) : null}
          <Pressable testID="squad-leave" accessibilityRole="button" onPress={() => setConfirming(true)} style={[styles.item, { backgroundColor: c.surface }]}>
            <LogOut size={20} color={c.destructive} />
            <Text style={[styles.label, { color: c.destructive }]}>Leave squad</Text>
          </Pressable>
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.base, borderRadius: radii.md },
  label: { fontFamily: type.weight.semibold, fontSize: 15 },
  text: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20, marginBottom: spacing.xs },
});
