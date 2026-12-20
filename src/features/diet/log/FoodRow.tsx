import { Check, Plus } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { radii, spacing, type } from '@/src/styles/tokens';
import { AmountEditor } from './AmountEditor';
import { VegMark } from '../ui/bits';

export interface FoodLike {
  name: string;
  portion_label: string;
  kcal: number;
  protein_g: number;
  is_veg: boolean | null;
}

/** A food with its portion; once picked, a portion count stepper appears. */
export function FoodRow({ food, qty, first, onToggle, onQty }: {
  food: FoodLike; qty: number | null; first: boolean; onToggle: () => void; onQty: (q: number) => void;
}) {
  const c = useThemeColors();
  const on = qty !== null;
  return (
    <View style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
      <View style={styles.body}>
        <View style={styles.title}>
          <VegMark veg={food.is_veg} />
          <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>{food.name}</Text>
        </View>
        <Text style={[styles.meta, { color: c.mutedText }]}>{food.portion_label ? `${food.portion_label} · ` : ''}{Math.round(food.kcal)} kcal · {Math.round(food.protein_g)} g protein</Text>
        {on ? (
          <AmountEditor name={food.name} portion={food.portion_label} kcal={food.kcal} qty={qty} onQty={onQty} />
        ) : null}
      </View>
      <Pressable onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${on ? 'Remove' : 'Add'} ${food.name}`}
        style={({ pressed }) => [styles.toggle, on ? { backgroundColor: c.primary } : { borderWidth: 1.5, borderColor: c.border }, pressed && { opacity: 0.7 }]}>
        {on ? <Check size={18} color={c.primaryText} strokeWidth={2.6} /> : <Plus size={18} color={c.text} strokeWidth={2.4} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 16, paddingLeft: spacing.base, paddingRight: spacing.md, minHeight: 64 },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { fontFamily: type.weight.semibold, fontSize: 15, flexShrink: 1 },
  meta: { fontFamily: type.weight.regular, fontSize: 13 },
  toggle: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
