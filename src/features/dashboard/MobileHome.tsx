import type { User } from '@supabase/supabase-js';
import { bottomNavClearance } from '@/src/components/navigation/bottomNavLayout';
import { useRouter } from 'expo-router';
import { ArrowDown, ArrowRight, Flame } from 'lucide-react-native';
import React, { type RefObject, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppNoticeCard } from '@/src/features/appConfig/ui/AppNoticeCard';
import { ArenaHomeCard } from '@/src/features/arena/ui/ArenaHomeCard';
import { useWeekStreak } from '@/src/features/progress/weekStreak';
import { RecapHomeCard } from '@/src/features/recap/ui/RecapHomeCard';
import { TodayGoalsCard } from '@/src/features/goals/ui/TodayGoalsCard';
import { ReadinessCard } from '@/src/features/readiness/ui/ReadinessCard';
import { useActivityData } from '@/src/hooks/useActivityData';
import { useReturnRefresh } from '@/src/hooks/useReturnRefresh';
import { useRetentionMetrics } from '@/src/hooks/useRetentionMetrics';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { getDailyInsight } from '@/src/lib/api/agent';
import type { UserProfile } from '@/src/lib/api/users';
import { localDateKey } from '@/src/lib/api/workoutSessions';
import { cacheGet, cacheKeys, cacheSet, cacheTTL } from '@/src/lib/cache';
import { useAICoach } from '@/src/providers/AICoachProvider';
import { useWorkoutOverlayInset } from '@/src/providers/WorkoutOverlayProvider';
import { radii, spacing, type } from '@/src/styles/tokens';
import { ContentSkeleton } from '@/src/components/ui/ContentSkeleton';
import { MilestoneNotice } from '@/src/components/ui/MilestoneNotice';
import { Entrance, StreakPulse } from '@/src/components/ui/Motion';
import { AdaptiveProgramCard } from '@/src/features/program/AdaptiveProgramCard';
import { TodayPickCard } from '@/src/features/workouts/today/TodayPickCard';
import { FiloCard } from './components/FiloCard';
import { HomeNutritionCard, HomeShortcuts } from './components/HomeShortcuts';
import { ActiveMissionCard } from './components/ActiveMissionCard';
import { ActivityHeatmap } from './components/ActivityHeatmap';
import { HomeLevelProgress, HomeWeekSummary } from './components/HomeProgress';
import { PlanTodayCard } from './components/PlanTodayCard';
import { getRecentTraining } from './homeActivity';
import { useSquad } from '@/src/features/squads/data';
import { SquadHomeCard, squadIsActive } from '@/src/features/squads/ui/SquadHomeCard';

interface MobileHomeProps {
  user: User;
  userProfile?: UserProfile | null;
  scrollRef?: RefObject<ScrollView | null>;
}

const FALLBACK_INSIGHT = 'Make room for a little movement today. Small, consistent steps add up.';

/** Home's Today page. The header above it (tabs, bell, profile) is HomeHeader. */
export function MobileHome({ user, userProfile, scrollRef }: MobileHomeProps) {
  const workoutInset = useWorkoutOverlayInset();
  const router = useRouter();
  const { openCenteredChat } = useAICoach();
  const palette = useThemeColors();
  const insets = useSafeAreaInsets();
  const metrics = useRetentionMetrics(user.id);
  const streak = useWeekStreak(user.id);
  const { state: squad, today: squadToday } = useSquad();
  const activity = useActivityData(metrics.sessions);
  const recentTraining = getRecentTraining(metrics.sessions);
  const [refreshing, setRefreshing] = useState(false);
  const [insight, setInsight] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const styles = useMemo(() => getStyles(palette), [palette]);
  const userName = userProfile?.first_name || userProfile?.username || user.user_metadata?.first_name || 'Athlete';
  const today = new Date();
  const hour = today.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const dateLabel = today.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

  // Dashboard text wins. Generate only when missing, and reuse the existing per-user/day cache.
  React.useEffect(() => {
    if (metrics.dailyInsight) { setInsight(metrics.dailyInsight); return; }
    if (metrics.loading) return;
    let cancelled = false;
    (async () => {
      try {
        const key = cacheKeys.dailyInsight(user.id, localDateKey(new Date()));
        const cached = await cacheGet<string>(key);
        if (cached) {
          if (!cancelled) setInsight(cached);
          return;
        }
        const result = await getDailyInsight();
        if (result?.insight) cacheSet(key, result.insight, cacheTTL.DAY).catch(() => undefined);
        if (!cancelled) setInsight(result?.insight || FALLBACK_INSIGHT);
      } catch {
        if (!cancelled) setInsight(FALLBACK_INSIGHT);
      }
    })();
    return () => { cancelled = true; };
  }, [metrics.dailyInsight, metrics.loading, user.id]);

  // Opened again hours later (or the next morning): the day on screen must be today's.
  useReturnRefresh(metrics.refresh, 10 * 60_000);

  const refresh = async () => {
    setRefreshing(true);
    try { await metrics.refresh(); } finally { setRefreshing(false); }
  };

  const workoutSection = (
    <View>
      {metrics.loading && !metrics.activeSession ? (
        <ContentSkeleton testID="home-workout-loading" label="Getting your day ready" />
      ) : metrics.error && !metrics.activeSession ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>Your progress is taking a moment</Text>
          <Text style={styles.secondaryText}>We couldn’t load your latest activity. Try again when you’re connected.</Text>
          <Pressable testID="home-retry" accessibilityRole="button" onPress={refresh} style={styles.retryButton}>
            <Text style={styles.actionText}>Try again</Text><ArrowRight size={18} color={styles.accent.color} />
          </Pressable>
        </View>
      ) : (
        <ActiveMissionCard
          activePlan={metrics.activePlan}
          activeSession={metrics.activeSession}
          currentDay={metrics.currentDay}
          nextExercisesCount={metrics.nextExercisesCount}
          currentDayIndex={metrics.currentDayIndex}
          totalDays={metrics.totalDays}
        />
      )}
    </View>
  );

  return (
    <ScrollView
      ref={scrollRef}
      testID="home-scroll"
      style={styles.screen}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingTop: spacing.md, paddingBottom: bottomNavClearance(insets.bottom) + spacing['2xl'] + workoutInset, paddingLeft: Math.max(insets.left, spacing.base), paddingRight: Math.max(insets.right, spacing.base) },
      ]}
      showsVerticalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} />}
    >
      <View style={styles.content}>
        <View style={styles.greetingBlock}>
          <Text style={styles.date}>{dateLabel}</Text>
          <Text style={styles.name} numberOfLines={2}>{greeting}, {userName}</Text>
        </View>

        <MilestoneNotice storageKey={`milestone:level:${user.id}`} scope="level" value={metrics.level}
          ready={!metrics.loading && !metrics.error} message={`Level ${metrics.level} reached. Keep it going!`} />
        {/* One gap between every section (styles.sections); sections never set their own outer margins.
            Before 2026-11-04 each had its own, and the Recovery card touched the Roam card. */}
        <View style={styles.sections}>
        {/* Update available / banner rows: renders nothing when there is no notice. */}
        <AppNoticeCard />
        {/* Filo + Nutrition have no other way in (Roam is the dock's centre), so they lead; a workout already running stays first. */}
        {metrics.activeSession ? <Entrance>{workoutSection}</Entrance> : null}
        <Entrance delay={30}><FiloCard insight={insight || FALLBACK_INSIGHT} onAsk={openCenteredChat} /></Entrance>
        <Entrance delay={40}><HomeNutritionCard /></Entrance>
        {/* Seasonal (December to mid-January); renders nothing otherwise, so no Entrance wrapper. */}
        <RecapHomeCard hasActivity={metrics.xp > 0 || metrics.sessions.length > 0} />
        {metrics.activeSession ? null : <Entrance delay={60}>{workoutSection}</Entrance>}
        {metrics.activeSession ? null : <Entrance delay={65}><TodayPickCard testID="home-today-pick" /></Entrance>}
        {/* Not in Entrance: it renders nothing without a program, and an empty wrapper keeps a gap. */}
        <AdaptiveProgramCard pitch={false} />
        {/* Not in an Entrance: its wrapper would keep a gap when the card renders nothing. */}
        <ReadinessCard />
        <Entrance delay={70}><HomeShortcuts><PlanTodayCard /></HomeShortcuts></Entrance>

        {/* A squad counts on you every day, so it sits up here; the pitch for one waits at the bottom. */}
        {squad && squadIsActive(squad) ? <SquadHomeCard state={squad} today={squadToday} /> : null}
        <TodayGoalsCard />

        {!metrics.loading && !metrics.error && (
          <View testID="home-momentum-section" style={styles.momentumSection}>
            <HomeWeekSummary
              activityDays={activity.days}
              weeklyWorkouts={recentTraining.workouts}
              weeklyVolume={recentTraining.volume}
              weeklyDuration={recentTraining.durationMinutes}
              weeklyCalories={recentTraining.calories}
              onViewActivity={() => router.push('/dashboard')}
            />
          </View>
        )}

        {!metrics.loading && !metrics.error && (
          <>
            <View style={styles.section}>
              <View style={styles.todayRow}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Your progress</Text>
                {streak ? (
                  <View accessible style={styles.streak} accessibilityLabel={`${streak.current_weeks} week streak`}>
                    <StreakPulse active={streak.current_weeks > 0}><Flame size={17} color={styles.accent.color} /></StreakPulse>
                    <Text style={styles.streakText}>{streak.current_weeks > 0 ? `${streak.current_weeks}-week streak` : 'A fresh start'}</Text>
                  </View>
                ) : null}
              </View>
              <HomeLevelProgress level={metrics.level} xp={metrics.xp} nextLevelXp={metrics.nextLevelXp} progressPercent={metrics.levelProgress} />
            </View>
            <Pressable
              testID="home-history"
              accessibilityRole="button"
              accessibilityState={{ expanded: historyOpen }}
              accessibilityLabel={`${historyOpen ? 'Hide' : 'Show'} workout activity history`}
              onPress={() => setHistoryOpen((previous) => !previous)}
              style={styles.historyButton}
            >
              <View style={styles.historyCopy}>
                <Text style={styles.historyTitle}>Activity history</Text>
                <Text style={styles.secondaryText}>See the days you showed up</Text>
              </View>
              <ArrowDown size={20} color={palette.mutedText} style={historyOpen ? styles.chevronOpen : undefined} />
            </Pressable>
            {historyOpen && (
              <View style={styles.history}>
                <ActivityHeatmap streak={streak} totalWorkouts={activity.totalWorkouts} totalActiveDays={activity.totalActiveDays} activityDays={activity.days} />
                <Text style={styles.historyNote}>Based on your most recent workout history.</Text>
              </View>
            )}
          </>
        )}
        {squad && !squadIsActive(squad) ? <SquadHomeCard state={squad} today={squadToday} /> : null}
        <ArenaHomeCard />
        </View>
      </View>
    </ScrollView>
  );
}

const getStyles = (palette: ReturnType<typeof useThemeColors>) => {
  const accent = palette.accent;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.background },
    scrollContent: { flexGrow: 1 },
    content: { width: '100%', maxWidth: 600, alignSelf: 'center' },
    accent: { color: accent },
    greetingBlock: { marginBottom: spacing.base },
    date: { fontFamily: type.weight.medium, fontSize: type.size.xs, lineHeight: 18, letterSpacing: 0.3, color: palette.mutedText, marginBottom: 2 },
    name: { fontFamily: type.weight.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.8, color: palette.text },
    todayRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.md },
    sectionTitle: { fontFamily: type.weight.semibold, fontSize: 21, lineHeight: 28, letterSpacing: -0.7, color: palette.text },
    streak: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    streakText: { fontFamily: type.weight.medium, fontSize: type.size.xs, lineHeight: 18, color: accent },
    sections: { gap: spacing.lg },
    momentumSection: { gap: spacing.md },
    section: {},
    pressed: { opacity: 0.75 },
    actionText: { fontFamily: type.weight.semibold, fontSize: 14, lineHeight: 22, color: accent },
    chevronOpen: { transform: [{ rotate: '180deg' }] },
    historyButton: { paddingVertical: spacing.base, flexDirection: 'row', alignItems: 'center', gap: spacing.base, borderTopWidth: 1, borderTopColor: palette.border },
    historyCopy: { flex: 1, gap: spacing.xs },
    historyTitle: { fontFamily: type.weight.semibold, fontSize: 15, lineHeight: 23, color: palette.text },
    history: {},
    historyNote: { fontFamily: type.weight.regular, fontSize: 11, color: palette.mutedText, lineHeight: 18 },
    secondaryText: { fontFamily: type.weight.regular, fontSize: 13, lineHeight: 21, color: palette.mutedText },
    stateCard: { borderRadius: radii.lg, backgroundColor: palette.surface, padding: spacing.base, gap: spacing.sm },
    stateTitle: { fontFamily: type.weight.semibold, fontSize: 16, lineHeight: 22, color: palette.text },
    retryButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'flex-start' },
  });
};
