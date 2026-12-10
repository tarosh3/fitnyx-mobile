import { useRouter } from 'expo-router';
import { ArrowRight, Pencil, Target } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useGoals, useTodayActivity } from '@/src/features/goals/data';
import { activityGoals, goalValue } from '@/src/features/goals/model';
import { ActivityGoalsSheet } from '@/src/features/goals/ui/ActivityGoalsSheet';
import { GoalRingsRow } from '@/src/features/goals/ui/GoalRings';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { spacing, type } from '@/src/styles/tokens';
import { MilestoneNotice } from '@/src/components/ui/MilestoneNotice';
import { useAuth } from '@/src/providers/AuthProvider';
import { localDateKey } from '@/src/lib/api/workoutSessions';

/** Home: today's distance / calories / steps against the daily goals. */
export function TodayGoalsCard() {
  const c = useThemeColors();
  const router = useRouter();
  const goals = useGoals();
  const { user } = useAuth();
  const { day, loaded } = useTodayActivity(goals.data?.weight_kg ?? null);
  const [editing, setEditing] = useState(false);
  const list = activityGoals(goals.data);
  // Before the first load (or on an older backend) there is nothing to show.
  if (!goals.data) return null;
  const done = list.filter((g) => goalValue(g.kind, day) >= g.target).length;

  return (
    <View testID="home-goals-card" style={styles.card}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.heading, { color: c.text }]}>Today’s goals</Text>
        {list.length ? (
          <Pressable testID="home-goals-edit" onPress={() => setEditing(true)} hitSlop={12} accessibilityRole="button"
            accessibilityLabel="Edit daily goals" style={styles.edit}>
            <Pencil size={17} color={c.mutedText} />
          </Pressable>
        ) : null}
      </View>

      {list.length ? (
        <>
          <Text style={[styles.title, { color: c.text }]}>
            {done === list.length ? 'All goals reached today' : done > 0 ? `${done} of ${list.length} reached` : 'Keep moving'}
          </Text>
          <GoalRingsRow goals={list} day={day} />
          {user && <MilestoneNotice storageKey={`milestone:goals:${user.id}`} scope={`${localDateKey(new Date())}:${list.map((g) => `${g.kind}:${g.target}`).join(',')}`}
            value={done} ready={loaded && !goals.loading && !goals.failed} message={done === list.length ? 'All daily goals reached!' : `${done} daily ${done === 1 ? 'goal' : 'goals'} reached!`} />}
          <Pressable onPress={() => router.push('/roam')} accessibilityRole="button" accessibilityLabel="Start a Roam"
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
            <Text style={[styles.linkText, { color: c.accent }]}>Start a Roam</Text>
            <ArrowRight size={16} color={c.accent} />
          </Pressable>
        </>
      ) : (
        <Pressable testID="home-goals-set" onPress={() => setEditing(true)} accessibilityRole="button"
          accessibilityLabel="Set daily goals for distance, calories or steps"
          style={({ pressed }) => [styles.empty, pressed && styles.pressed]}>
          <View style={[styles.emptyIcon, { backgroundColor: c.accentSoft }]}><Target size={22} color={c.accent} /></View>
          <View style={styles.emptyCopy}>
            <Text style={[styles.title, { color: c.text }]}>Set a daily goal</Text>
            <Text style={[styles.body, { color: c.mutedText }]}>Track distance, calories or steps each day.</Text>
          </View>
          <ArrowRight size={18} color={c.mutedText} />
        </Pressable>
      )}

      <ActivityGoalsSheet visible={editing} goals={goals.data} onSave={goals.save} onClose={() => setEditing(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 24 },
  // Same as Home's other section titles (Last 7 days, Your progress).
  heading: { fontFamily: type.weight.semibold, fontSize: 21, lineHeight: 28, letterSpacing: -0.6 },
  edit: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  title: { fontFamily: type.weight.semibold, fontSize: 17 },
  body: { fontFamily: type.weight.regular, fontSize: 12, lineHeight: 18 },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 6, minHeight: 44 },
  linkText: { fontFamily: type.weight.semibold, fontSize: 15 },
  pressed: { opacity: 0.8 },
  empty: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  emptyIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  emptyCopy: { flex: 1, gap: 2 },
});
