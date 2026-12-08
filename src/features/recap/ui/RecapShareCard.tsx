import React, { forwardRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CARD_SIZE, DISPLAY, SAFE, Wordmark } from '@/src/features/share/cards/parts';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { type } from '@/src/styles/tokens';
import type { Recap } from '../model';
import { num, summaryStats } from '../slides';

/** The year as one story-sized card (360×640 logical), captured to a 1080-px PNG to share. */
export const RecapShareCard = forwardRef<View, { recap: Recap; name: string }>(({ recap, name }, ref) => {
  const p = useThemeColors().share.night;
  const stats = summaryStats(recap);
  return (
    <View ref={ref} collapsable={false} style={[styles.card, { backgroundColor: p.bg }]}>
      <Wordmark color={p.text} accent={p.accent} size={16} />
      <View style={styles.middle}>
        <Text style={[styles.kicker, { color: p.accent }]}>{name ? `${name.toUpperCase()}’S ${recap.year}` : `MY ${recap.year}`}</Text>
        {/* Anton fills its line box: the label above needs a gap or it touches the digits. */}
        {/* No adjustsFontSizeToFit: Anton's glyphs are taller than this line height, so iOS shrank "36" to a few points.
            At most 366 (three digits, ~225 of 308 pt) always fits. */}
        <Text style={[styles.hero, { color: p.text }]} numberOfLines={1}>{num(recap.activeDays)}</Text>
        <Text style={[styles.heroLabel, { color: p.text }]}>ACTIVE DAYS</Text>
      </View>
      <View style={styles.grid}>
        {stats.map((s) => (
          <View key={s.label} style={[styles.cell, { backgroundColor: p.panel }]}>
            <Text style={[styles.cellValue, { color: p.ink }]} numberOfLines={1} adjustsFontSizeToFit>{s.value}</Text>
            <Text style={[styles.cellLabel, { color: p.panelMuted }]}>{s.label.toUpperCase()}</Text>
          </View>
        ))}
      </View>
      <Text style={[styles.foot, { color: p.muted }]}>Tracked with FitNyx</Text>
    </View>
  );
});
RecapShareCard.displayName = 'RecapShareCard';

const styles = StyleSheet.create({
  card: {
    width: CARD_SIZE.story.width, height: CARD_SIZE.story.height, paddingTop: SAFE.story.top, paddingBottom: SAFE.story.bottom,
    paddingHorizontal: SAFE.story.side, justifyContent: 'space-between',
  },
  middle: { gap: 0 },
  kicker: { fontFamily: type.weight.bold, fontSize: 14, letterSpacing: 2, marginBottom: 5 },
  hero: { fontFamily: DISPLAY, fontSize: 150, lineHeight: 168 },
  heroLabel: { fontFamily: DISPLAY, fontSize: 30, letterSpacing: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { width: '48%', flexGrow: 1, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, gap: 2 },
  cellValue: { fontFamily: DISPLAY, fontSize: 28, lineHeight: 34 },
  cellLabel: { fontFamily: type.weight.bold, fontSize: 11, letterSpacing: 1.2 },
  foot: { fontFamily: type.weight.medium, fontSize: 12 },
});
