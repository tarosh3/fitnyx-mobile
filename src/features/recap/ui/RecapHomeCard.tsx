import { useFocusEffect, useRouter } from 'expo-router';
import { ArrowRight, Sparkles } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFeatureFlag } from '@/src/features/appConfig/store';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { cacheGetStale, cacheKeys } from '@/src/lib/cache';
import { useAuth } from '@/src/providers/AuthProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { recapYear, type Recap } from '../model';

/**
 * Home, December to mid-January: the way into the year recap (remote flag
 * `year_recap`). Reads only the saved recap for its line; the year's data
 * is fetched when the recap opens, never on Home.
 */
export function RecapHomeCard({ hasActivity }: { hasActivity: boolean }) {
  const on = useFeatureFlag('year_recap', true);
  const year = recapYear(new Date());
  // A brand-new user has no year to look back on.
  if (!on || year == null || !hasActivity) return null;
  return <Card year={year} />;
}

function Card({ year }: { year: number }) {
  const c = useThemeColors();
  const p = c.share.night;
  const router = useRouter();
  const { user } = useAuth();
  const [days, setDays] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    if (user) cacheGetStale<Recap>(cacheKeys.yearRecap(user.id, year)).then((r) => setDays(r?.activeDays ?? null));
  }, [user, year]));
  const line = days ? `${days} active days and counting. See the whole year.` : 'Your workouts, Roams and records, all in one story.';
  return (
    <Pressable testID="home-recap" onPress={() => router.push(`/recap?year=${year}`)} accessibilityRole="button"
      accessibilityLabel={`Your ${year} in FitNyx. ${line}`}
      style={({ pressed }) => [styles.card, { backgroundColor: p.bg }, pressed && styles.pressed]}>
      <View style={styles.head}>
        <Sparkles size={18} color={p.accent} />
        <Text style={[styles.eyebrow, { color: p.accent }]}>YEAR IN REVIEW</Text>
      </View>
      <Text style={[styles.title, { color: p.text }]}>Your {year} in FitNyx</Text>
      <Text style={[styles.sub, { color: p.muted }]}>{line}</Text>
      <View style={styles.cta}>
        <Text style={[styles.ctaText, { color: p.accent }]}>Open recap</Text>
        <ArrowRight size={16} color={p.accent} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii['2xl'], padding: spacing.lg, gap: spacing.sm },
  pressed: { opacity: 0.85 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  eyebrow: { fontFamily: type.weight.bold, fontSize: 12, letterSpacing: 1.4 },
  title: { fontFamily: type.weight.bold, fontSize: 22 },
  sub: { fontFamily: type.weight.regular, fontSize: 14, lineHeight: 20 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  ctaText: { fontFamily: type.weight.semibold, fontSize: 14 },
});
