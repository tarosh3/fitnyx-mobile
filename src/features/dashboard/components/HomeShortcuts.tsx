import { ContourArt } from '@/src/components/art/ContourArt';
import { useRouter } from 'expo-router';
import { ArrowRight, Droplets } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { radii, spacing, type } from '@/src/styles/tokens';
import { HomePressable } from './HomePressable';

/** Nutrition's only way in, so it sits near the top of Home. */
export function HomeNutritionCard() {
  const c = useThemeColors();
  const router = useRouter();
  return (
    <HomePressable testID="home-nutrition" accessibilityRole="button" accessibilityLabel="Nutrition: your meal plan, macros and food log. Log meals"
      onPress={() => router.push('/diet')} style={[styles.nutrition, { backgroundColor: c.card }]}>
      <View style={styles.nutritionCopy}>
        <Text style={[styles.nutritionTitle, { color: c.text }]}>Nutrition</Text>
        <Text style={[styles.nutritionText, { color: c.mutedText }]}>Meal plan, macros and food log</Text>
        <View style={styles.action}><Text style={[styles.actionText, { color: c.accent }]}>Log meals</Text><ArrowRight size={16} color={c.accent} /></View>
      </View>
      <View pointerEvents="none"><ContourArt subject="nutrition" width={104} height={73} /></View>
    </HomePressable>
  );
}

/** Today's plan targets (eat · burn · train) and the water row. */
export function HomeShortcuts({ children }: { children?: React.ReactNode }) {
  const c = useThemeColors();
  const router = useRouter();
  return (
    <View style={styles.group}>
      {children}
      <HomePressable testID="home-water" accessibilityRole="button" accessibilityLabel="Open Water: stay hydrated"
        onPress={() => router.push('/water')} style={[styles.water, { borderTopColor: c.border }]}>
        <Droplets size={21} strokeWidth={1.7} color={c.diet.water} />
        <View style={styles.waterCopy}><Text style={[styles.waterTitle, { color: c.text }]}>Stay hydrated</Text><Text style={[styles.waterSubtitle, { color: c.mutedText }]}>Log your water</Text></View>
        <ArrowRight size={18} color={c.mutedText} />
      </HomePressable>
    </View>
  );
}

const styles = StyleSheet.create({
  nutrition: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radii['2xl'], padding: spacing.lg },
  nutritionCopy: { flex: 1, gap: spacing.xs },
  nutritionTitle: { fontFamily: type.weight.bold, fontSize: 19, lineHeight: 24, letterSpacing: -0.4 },
  nutritionText: { fontFamily: type.weight.regular, fontSize: 13, lineHeight: 18 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: spacing.xs },
  actionText: { flexShrink: 1, fontFamily: type.weight.semibold, fontSize: 14, lineHeight: 20 },
  group: { gap: spacing.md },
  water: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xs, minHeight: 52, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  waterCopy: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: spacing.sm, rowGap: 2 },
  waterTitle: { fontFamily: type.weight.medium, fontSize: 13, lineHeight: 19 },
  waterSubtitle: { fontFamily: type.weight.regular, fontSize: type.size.xs, lineHeight: 18 },
});
