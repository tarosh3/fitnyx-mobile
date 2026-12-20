import { ScreenEdgeFade } from '@/src/components/ui/ScreenEdgeFade';
import { ContentSkeleton } from '@/src/components/ui/ContentSkeleton';
import { LoadError } from '@/src/components/ui/LoadError';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bottomNavClearance } from '@/src/components/navigation/bottomNavLayout';
import { ArenaPill } from '@/src/features/arena/ui/ArenaPill';
import { useNetworkStatus } from '@/src/hooks/useNetworkStatus';
import { useRetentionMetrics } from '@/src/hooks/useRetentionMetrics';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { localDateKey } from '@/src/lib/api/workoutSessions';
import { useAuth } from '@/src/providers/AuthProvider';
import { useOverlayInset } from '@/src/providers/WorkoutOverlayProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { useBodyMetrics, useProgressDaily, useProgressStrength, useProgressSummary } from './data';
import {
  autoGran, bucketize, pctChange, previousRange, rangeTitle, resolveGran, resolveRange, spanDays, sumDays,
  type Gran, type RangeChoice,
} from './range';
import { CustomRangeSheet } from './ui/CustomRangeSheet';
import { GranSwitch, RangeChips } from './ui/RangeBar';
import { BodyView } from './views/BodyView';
import { FuelView } from './views/FuelView';
import { OverviewView } from './views/OverviewView';
import { RoamView } from './views/RoamView';
import { StrengthView } from './views/StrengthView';

type Segment = 'overview' | 'strength' | 'roam' | 'body' | 'fuel';
const SEGMENTS: { key: Segment; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'strength', label: 'Strength' },
  { key: 'roam', label: 'Roam' },
  { key: 'body', label: 'Body' },
  { key: 'fuel', label: 'Fuel' },
];

const longDate = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** The Progress tab: one range (preset or custom, up to a year) drives every view. */
export function ProgressScreen() {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const workoutInset = useOverlayInset();
  const scroll = useRef<ScrollView>(null);
  const { user } = useAuth();
  const { isOnline } = useNetworkStatus();
  const userId = user?.id;
  const today = localDateKey(new Date());
  const [segment, setSegment] = useState<Segment>('overview');
  const [choice, setChoice] = useState<RangeChoice>({ preset: '7d' });
  const [requestedGran, setGran] = useState<Gran>('day');
  const [sheet, setSheet] = useState(false);

  const range = useMemo(() => resolveRange(choice, today), [choice, today]);
  const span = spanDays(range);
  const gran = resolveGran(requestedGran, span);
  const monthRange = useMemo(() => ({ from: `${today.slice(0, 7)}-01`, to: today }), [today]);

  const daily = useProgressDaily(userId, range);
  // The calendar needs this month's days; most ranges (with the period before
  // them) already include them, so only fetch the month separately when not.
  const monthCovered = range.to === today && previousRange(range).from <= monthRange.from;
  const month = useProgressDaily(userId, monthRange, !monthCovered);
  const summary = useProgressSummary(userId);
  const strength = useProgressStrength(userId, range, segment === 'strength');
  const body = useBodyMetrics(userId, segment === 'body');
  const { dailyInsight } = useRetentionMetrics(userId);

  const days = daily.data?.days ?? [];
  const totals = sumDays(days, range);
  const prev = sumDays(days, previousRange(range));
  const buckets = useMemo(() => bucketize(days, range, gran, today), [days, range, gran, today]);
  const [refreshing, setRefreshing] = useState(false);

  const pick = (next: RangeChoice) => {
    setChoice(next);
    setGran(autoGran(spanDays(resolveRange(next, today))));
  };
  const refresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([daily.refetch(), monthCovered ? null : month.refetch(), summary.refetch(), segment === 'strength' ? strength.refetch() : null]);
    setRefreshing(false);
  };
  const common = { buckets, totals, span, gran };

  return (
    <View style={[styles.screen, { backgroundColor: c.background }]}>
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg, paddingBottom: bottomNavClearance(insets.bottom) + 32 + workoutInset }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />}>
        <View style={styles.head}>
          <View>
            <Text style={[styles.date, { color: c.mutedText }]}>{longDate(new Date())}</Text>
            <Text style={[styles.h1, { color: c.text }]} accessibilityRole="header">Progress</Text>
          </View>
          <ArenaPill />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.segScroll} contentContainerStyle={styles.segs} accessibilityRole="tablist">
          {SEGMENTS.map((s) => {
            const on = s.key === segment;
            return (
              <Pressable key={s.key} testID={`progress-${s.key}`} onPress={() => setSegment(s.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
                style={[styles.seg, { backgroundColor: on ? c.text : 'transparent', borderColor: on ? c.text : c.border }]}>
                <Text style={[styles.segText, { color: on ? c.background : c.text }]}>{s.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <RangeChips choice={choice} onPreset={pick} onCustom={() => setSheet(true)} />
        <View style={styles.rangeRow}>
          <Text style={[styles.rangeTitle, { color: c.text }]} numberOfLines={1}>{rangeTitle(choice, range)}</Text>
          {segment !== 'body' ? <GranSwitch value={gran} span={span} onChange={setGran} /> : null}
        </View>
        {/* Offline with nothing cached for this range reads as a connectivity
            state, not "no progress" — don't imply the user has no data. */}
        {daily.failed ? (
          <LoadError testID="progress-load-error" onRetry={refresh}
            message={isOnline ? 'Couldn’t reach the server. Your progress will load as soon as it answers.' : 'You’re offline. Your progress will show once you’re back online.'} />
        ) : null}

        {/* Totals from no data would read as real zeros ("0h 00m"), so wait for the first load. */}
        {!daily.data && !daily.failed && ['overview', 'strength', 'roam'].includes(segment) ? (
          <ContentSkeleton testID="progress-loading" variant="progress" label="Loading your progress" />
        ) : null}

        {daily.data && segment === 'overview' ? (
          <OverviewView {...common} change={pctChange(totals.workoutSec + totals.roamSec, prev.workoutSec + prev.roamSec)}
            summary={summary.data} monthDays={(monthCovered ? daily.data?.days : month.data?.days) ?? []} today={today} insight={dailyInsight}
            onStrength={() => { setSegment('strength'); scroll.current?.scrollTo({ y: 0, animated: true }); }} />
        ) : null}
        {daily.data && segment === 'strength' ? <StrengthView {...common} change={pctChange(totals.volumeKg, prev.volumeKg)} strength={strength.data} loading={strength.loading} failed={strength.failed} onRetry={strength.refetch} /> : null}
        {daily.data && segment === 'roam' ? <RoamView {...common} change={pctChange(totals.distanceM, prev.distanceM)} summary={summary.data} today={today} /> : null}
        {segment === 'body' && body.loading ? <ContentSkeleton variant="progress" label="Loading body measurements" /> : segment === 'body' && body.failed ? (
          <LoadError testID="body-load-error" message="Couldn’t load your body stats. They’ll show once the server answers." onRetry={body.refetch} />
        ) : segment === 'body' ? <BodyView history={body.history} targetKg={body.targetKg} range={range} /> : null}
        {segment === 'fuel' ? <FuelView userId={userId} range={range} buckets={buckets} gran={gran} /> : null}
      </ScrollView>

      <CustomRangeSheet visible={sheet} initial={range} today={today} onClose={() => setSheet(false)}
        onApply={(r) => { pick({ custom: r }); setSheet(false); }} />
      <ScreenEdgeFade edge="top" inset={insets.top} fade={12} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: spacing.base, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md },
  date: { fontFamily: type.weight.bold, fontSize: 11, letterSpacing: type.tracking.eyebrow, textTransform: 'uppercase' },
  h1: { fontFamily: type.weight.extrabold, fontSize: 34, letterSpacing: -0.6, marginTop: 4 },
  segScroll: { marginHorizontal: -spacing.base },
  segs: { flexGrow: 1, justifyContent: 'space-between', gap: 6, paddingHorizontal: spacing.base },
  seg: { minHeight: 40, paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  segText: { fontFamily: type.weight.semibold, fontSize: 14 },
  rangeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 40 },
  rangeTitle: { flex: 1, fontFamily: type.weight.semibold, fontSize: 14 },
});
