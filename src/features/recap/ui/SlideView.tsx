import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import { spacing, type } from '@/src/styles/tokens';
import type { RecapSlide } from '../slides';

/**
 * One recap slide in the app: a kicker, the big number, a few lines and stats.
 * Uses the share palette (the same in both themes), with Inter for numbers:
 * Anton is kept for the exported card.
 */
export function SlideView({ slide }: { slide: RecapSlide }) {
  const p = useThemeColors().share.night;
  return (
    <View testID={`recap-slide-${slide.id}`} style={styles.wrap} accessible accessibilityLabel={describeSlide(slide)}>
      <Text style={[styles.kicker, { color: p.accent }]}>{slide.kicker}</Text>
      <View style={styles.heroRow}>
        <Text style={[styles.hero, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{slide.hero.value}</Text>
        {slide.hero.unit ? <Text style={[styles.unit, { color: p.text }]}>{slide.hero.unit}</Text> : null}
      </View>
      <Text style={[styles.heroLabel, { color: p.text }]}>{slide.hero.label}</Text>
      {slide.lines.length ? (
        <View style={styles.lines}>
          {slide.lines.map((l) => <Text key={l} style={[styles.line, { color: p.muted }]}>{l}</Text>)}
        </View>
      ) : null}
      {slide.stats.length ? (
        <View style={[styles.stats, { borderTopColor: p.faint }]}>
          {slide.stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <Text style={[styles.statValue, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit>{s.value}</Text>
              <Text style={[styles.statLabel, { color: p.muted }]}>{s.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** What a screen reader says for a slide. */
export function describeSlide(s: RecapSlide): string {
  return [`${s.hero.value}${s.hero.unit ? ` ${s.hero.unit}` : ''} ${s.hero.label}`, ...s.lines, ...s.stats.map((x) => `${x.label}: ${x.value}`)].join('. ');
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  kicker: { fontFamily: type.weight.bold, fontSize: 13, letterSpacing: 1.6 },
  heroRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, marginTop: spacing.md },
  hero: { fontFamily: type.weight.extrabold, fontSize: 96, lineHeight: 104, fontVariant: ['tabular-nums'], flexShrink: 1 },
  unit: { fontFamily: type.weight.bold, fontSize: 28 },
  heroLabel: { fontFamily: type.weight.semibold, fontSize: 22, lineHeight: 28 },
  lines: { gap: spacing.sm, marginTop: spacing.lg },
  line: { fontFamily: type.weight.medium, fontSize: 17, lineHeight: 24 },
  stats: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl, paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth },
  stat: { flex: 1, gap: 2 },
  statValue: { fontFamily: type.weight.extrabold, fontSize: 22, fontVariant: ['tabular-nums'] },
  statLabel: { fontFamily: type.weight.regular, fontSize: 13 },
});
