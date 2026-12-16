import { Link2 } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { type SupersetPlace, supersetLabel } from '@/src/features/workouts/supersets';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { type } from '@/src/styles/tokens';

/** "Superset A · 1 of 2" above an exercise's name. */
export function SupersetTag({ place }: { place: SupersetPlace }) {
  const c = useThemeColors();
  return (
    <View style={styles.row}>
      <Link2 size={14} color={c.accent} />
      <Text style={[styles.text, { color: c.accent }]} numberOfLines={1}>{supersetLabel(place)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  text: { flexShrink: 1, fontFamily: type.weight.bold, fontSize: 13 },
});
