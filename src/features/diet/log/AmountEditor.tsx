import { Minus, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { radii, spacing, type } from '@/src/styles/tokens';
import { MAX_QTY, portionGrams, shownQty, stepQty, typedQty } from './portion';

/** −/+ by half a portion, or type any amount, in portions or (when the portion says) in grams. */
export function AmountEditor({ name, portion, kcal, qty, onQty }: { name: string; portion: string; kcal: number; qty: number; onQty: (q: number) => void }) {
  const c = useThemeColors();
  const grams = portionGrams(portion);
  const [inGrams, setInGrams] = useState(false);
  const unit = inGrams ? grams : null;
  // What's being typed, until it's left; otherwise the amount itself.
  const [text, setText] = useState<string | null>(null);
  const step = (dir: 1 | -1) => { setText(null); onQty(stepQty(qty, dir)); };
  const btn = (dir: 1 | -1, disabled: boolean) => (
    <Pressable onPress={() => step(dir)} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${dir > 0 ? 'More' : 'Less'} ${name}`}
      style={({ pressed }) => [styles.btn, { borderColor: c.border, backgroundColor: c.surface }, disabled && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}>
      {dir > 0 ? <Plus size={16} color={c.text} strokeWidth={2.4} /> : <Minus size={16} color={c.text} strokeWidth={2.4} />}
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {btn(-1, qty <= 0.5)}
      <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
        <TextInput
          testID="food-amount"
          value={text ?? shownQty(qty, unit)}
          onChangeText={(v) => {
            const t = v.replace(/[^0-9.,]/g, '').slice(0, 6);
            setText(t);
            const q = typedQty(t, unit);
            if (q !== null) onQty(q);
          }}
          onBlur={() => setText(null)}
          selectTextOnFocus
          keyboardType="decimal-pad"
          accessibilityLabel={`${name}, amount in ${unit ? 'grams' : 'portions'}`}
          style={[styles.input, { color: c.text }]}
        />
        {grams ? (
          <Pressable onPress={() => { setText(null); setInGrams((v) => !v); }} accessibilityRole="button" accessibilityLabel={inGrams ? 'Use portions' : 'Use grams'} hitSlop={8}
            style={[styles.unit, { backgroundColor: c.accentSoft }]}>
            <Text style={[styles.unitText, { color: c.accent }]}>{inGrams ? 'g' : '×'}</Text>
          </Pressable>
        ) : <Text style={[styles.unitText, styles.plain, { color: c.mutedText }]}>×</Text>}
      </View>
      {btn(1, qty >= MAX_QTY)}
      <Text style={[styles.kcal, { color: c.text }]} accessibilityLiveRegion="polite">{Math.round(kcal * qty)} kcal</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  btn: { width: 44, height: 44, borderRadius: radii.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  box: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderRadius: radii.md, borderWidth: 1, paddingRight: 6 },
  input: { minWidth: 46, paddingVertical: 0, paddingLeft: 10, paddingRight: 4, minHeight: 42, textAlign: 'center', fontFamily: type.weight.bold, fontSize: 15, fontVariant: ['tabular-nums'] },
  unit: { minWidth: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  unitText: { fontFamily: type.weight.bold, fontSize: 14 },
  plain: { paddingHorizontal: spacing.xs },
  kcal: { flex: 1, textAlign: 'right', fontFamily: type.weight.bold, fontSize: 14 },
});
