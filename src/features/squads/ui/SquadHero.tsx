import { Check, Flame, Minus, X } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { Squad, SquadResult } from '@/src/lib/api/squads';
import { radii, spacing, type } from '@/src/styles/tokens';
import { plural, squadStatus } from '../model';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RESULT_LABEL: Record<SquadResult, string> = { hit: 'done', missed: 'missed', skipped: 'didn’t count' };

/** "2026-12-07" → "7 Dec": the Monday the week began. */
const weekDay = (iso: string) => { const [, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };

/** This week at a glance: how many have done their part, what's next, and the weeks before. */
export function SquadHero({ squad, today }: { squad: Squad; today: string }) {
  const c = useThemeColors();
  const s = squadStatus(squad, today);
  const weeks = squad.recent_weeks;
  return (
    <View testID="squad-hero" style={[styles.card, { backgroundColor: c.accentSoft }]}>
      <View style={styles.top}>
        <Text style={[styles.eyebrow, { color: c.accent }]}>{`${plural(squad.goal_days, 'day')} each this week`.toUpperCase()}</Text>
        {squad.streak > 0 ? (
          <View style={styles.streak} accessible accessibilityLabel={`${plural(squad.streak, 'week')} in a row`}>
            <Flame size={16} color={c.accent} /><Text style={[styles.streakText, { color: c.accent }]}>{plural(squad.streak, 'full week')} in a row</Text>
          </View>
        ) : null}
      </View>
      <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>{s.title}</Text>
      {s.total > 1 ? (
        <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: s.total }, (_, i) => <View key={i} style={[styles.bar, { backgroundColor: i < s.done ? c.primary : c.border }]} />)}
        </View>
      ) : null}
      <Text style={[styles.line, { color: c.text }]}>{s.line}</Text>
      {weeks.length ? (
        <View style={styles.weeks}>
          <Text style={[styles.weeksLabel, { color: c.mutedText }]}>{squad.best > 1 ? `Best run: ${squad.best} full weeks` : 'Past weeks'}</Text>
          <Text style={[styles.weeksLabel, { color: c.text }]}>{`${weeks.filter((w) => w.result === 'hit').length} of the last ${plural(weeks.length, 'week')} reached`}</Text>
          <View style={styles.weekRow}>
            {weeks.map((w) => (
              <View key={w.week} style={styles.weekCol} accessible accessibilityLabel={`Week of ${weekDay(w.week)}: ${RESULT_LABEL[w.result]}`}>
              <View
                style={[styles.week, w.result === 'hit' ? { backgroundColor: c.primary, borderColor: c.primary } : { borderColor: c.border }]}>
                {w.result === 'hit' ? <Check size={14} color={c.primaryText} strokeWidth={3} />
                  : w.result === 'missed' ? <X size={14} color={c.mutedText} strokeWidth={2.5} /> : <Minus size={14} color={c.mutedText} />}
              </View>
              <Text style={[styles.weekDate, { color: c.mutedText }]}>{weekDay(w.week)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii['2xl'], padding: spacing.lg, gap: spacing.md },
  top: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  eyebrow: { fontFamily: type.weight.bold, fontSize: 12, letterSpacing: 1 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  streakText: { fontFamily: type.weight.bold, fontSize: 13 },
  title: { fontFamily: type.weight.extrabold, fontSize: 30, lineHeight: 36, letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  bars: { flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 8, borderRadius: 4 },
  line: { fontFamily: type.weight.medium, fontSize: 15, lineHeight: 21 },
  weeks: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginTop: spacing.xs },
  weeksLabel: { fontFamily: type.weight.medium, fontSize: 13 },
  weekRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, width: '100%' },
  weekCol: { alignItems: 'center', gap: 3, minWidth: 34 },
  weekDate: { fontFamily: type.weight.medium, fontSize: 12 },
  week: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
