import { CalendarCheck, HeartHandshake, UsersRound } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Illustration } from '@/src/components/art/Illustration';
import { Button } from '@/src/features/workouts/ui/Chrome';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { spacing, type } from '@/src/styles/tokens';
import { MAX_MEMBERS } from '../model';

const STEPS = [
  { Icon: UsersRound, text: `Bring up to ${MAX_MEMBERS - 1} friends.` },
  { Icon: CalendarCheck, text: 'Choose how many days each of you will train, every week.' },
  { Icon: HeartHandshake, text: 'The week counts only when everyone does their part.' },
];

/** No squad yet: what it is, in three lines, and one button. */
export function SquadIntro({ onCreate }: { onCreate: () => void }) {
  const c = useThemeColors();
  return (
    <View testID="squad-intro" style={styles.wrap}>
      <Illustration name="community" size={200} />
      <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>One goal, together</Text>
      <View style={styles.steps}>
        {STEPS.map(({ Icon, text }) => (
          <View key={text} style={styles.step}>
            <View style={[styles.icon, { backgroundColor: c.accentSoft }]}><Icon size={20} color={c.accent} /></View>
            <Text style={[styles.text, { color: c.text }]}>{text}</Text>
          </View>
        ))}
      </View>
      <Button testID="squad-create" title="Create a squad" onPress={onCreate} style={styles.button} />
      <Text style={[styles.note, { color: c.mutedText }]}>Your squad sees which days you trained, never what you did.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg, paddingTop: spacing.sm },
  title: { fontFamily: type.weight.extrabold, fontSize: 26, lineHeight: 32, letterSpacing: -0.6, textAlign: 'center' },
  steps: { gap: spacing.md },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, fontFamily: type.weight.medium, fontSize: 15, lineHeight: 21 },
  button: { flexGrow: 0 },
  note: { fontFamily: type.weight.regular, fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
