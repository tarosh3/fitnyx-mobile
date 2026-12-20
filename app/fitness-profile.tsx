import { useRouter } from 'expo-router';
import {
  Activity,
  ChevronLeft,
  Dumbbell,
  Flame,
  Heart,
  Sparkles,
  Sunrise,
  Sunset,
  Target,
  Trophy,
  Zap,
} from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardSpace } from '@/src/components/ui/KeyboardSpace';
import { ConfirmModal } from '@/src/components/ui/ConfirmModal';
import { SaveBar } from '@/src/components/ui/SaveBar';
import { ScreenEdgeFade } from '@/src/components/ui/ScreenEdgeFade';
import { Field } from '@/src/components/ui/Field';
import { PressableScale } from '@/src/components/ui/PressableScale';
import { SegmentedControl } from '@/src/components/ui/SegmentedControl';
import { useSaveState } from '@/src/components/ui/useSaveState';
import { useNetworkStatus } from '@/src/hooks/useNetworkStatus';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { cacheGetStale, cacheKeys, cacheSet, cacheTTL } from '@/src/lib/cache';
import { useAuth } from '@/src/providers/AuthProvider';
import {
  FitnessProfile,
  getFitnessProfile,
  updateFitnessProfile,
  type FitnessProfileUpdate,
} from '@/src/lib/api/onboarding';
import { kgToLbs, lbsToKg, useWeightUnit } from '@/src/lib/prefs';
import { fmtWeight, limitDecimals } from '@/src/lib/decimal';
import { DAYS, dayLabel, DIETARY, durationOptions, INJURIES, readDays, readDietary, readEquipment, readInjuries, writeInjuries } from '@/src/features/profile/fitnessProfile';
import { radii, spacing, type as t } from '@/src/styles/tokens';
import { useToast } from '@/src/features/workouts/ui/Toast';

// The onboarding goal ids (GoalStep): the plan, Filo and the diet read these.
const PRIMARY_GOALS = [
  { value: 'lose_fat', label: 'Reduce body fat', icon: Flame },
  { value: 'build_muscle', label: 'Gain muscle', icon: Dumbbell },
  { value: 'improve_strength', label: 'Improve strength', icon: Zap },
  { value: 'improve_flexibility', label: 'Stay active', icon: Activity },
  { value: 'improve_health', label: 'Overall health', icon: Heart },
  { value: 'reduce_stress', label: 'Boost energy', icon: Sparkles },
] as const;

// Ids this screen saved before it used the onboarding goals.
const LEGACY_GOALS: Record<string, string> = {
  lose_weight: 'lose_fat',
  endurance: 'improve_health',
  flexibility: 'improve_flexibility',
  wellness: 'improve_health',
};

const EXPERIENCE_LEVELS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
] as const;

const WORKOUT_TYPES = [
  { value: 'strength', label: 'Strength', icon: Dumbbell },
  { value: 'hiit', label: 'HIIT', icon: Zap },
  { value: 'yoga', label: 'Yoga', icon: Heart },
  { value: 'cardio', label: 'Cardio', icon: Flame },
  { value: 'mobility', label: 'Mobility', icon: Activity },
] as const;

const TIME_SLOTS = [
  { value: 'morning', label: 'Morning', icon: Sunrise },
  { value: 'afternoon', label: 'Afternoon', icon: Sparkles },
  { value: 'evening', label: 'Evening', icon: Sunset },
] as const;

const EQUIPMENT_OPTIONS = [
  { value: 'bodyweight', label: 'Bodyweight' },
  { value: 'dumbbells', label: 'Dumbbells' },
  { value: 'barbell', label: 'Barbell' },
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'bands', label: 'Bands' },
  { value: 'machines', label: 'Gym machines' },
  { value: 'cardio_machine', label: 'Cardio machines' },
];

type Tab = 'goals' | 'preferences' | 'health';

export default function FitnessProfileScreen() {
  const c = useThemeColors();
  const toast = useToast();
  const { user } = useAuth();
  const { isOnline } = useNetworkStatus();
  // Nothing loaded (offline, no cached copy): the form shows defaults, and
  // saving them would overwrite the real profile — so saving is blocked.
  const [loadFailed, setLoadFailed] = useState(false);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [weightUnit] = useWeightUnit();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<Tab>('goals');

  const [primaryGoal, setPrimaryGoal] = useState<string>('');
  const [experienceLevel, setExperienceLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [yearsTraining, setYearsTraining] = useState('');
  const [targetWeight, setTargetWeight] = useState('');
  const [weeklyTarget, setWeeklyTarget] = useState(3);
  const [workoutTypes, setWorkoutTypes] = useState<string[]>([]);
  const [duration, setDuration] = useState(45);
  const [days, setDays] = useState<string[]>([]);
  const [timeSlot, setTimeSlot] = useState<string>('');
  const [equipment, setEquipment] = useState<string[]>([]);
  const [dietary, setDietary] = useState<string[]>([]);
  const [injuries, setInjuries] = useState<string[]>([]);
  const [injuryNote, setInjuryNote] = useState('');
  // Sent only when changed here: "full_gym" from onboarding says more than a list of chips.
  const loadedEquipment = useRef('');
  const [saveError, setSaveError] = useState<string | null>(null);

  // Every editable field: Save is live only when one differs from what was loaded or saved.
  const form = useSaveState(
    { primaryGoal, experienceLevel, yearsTraining, targetWeight, weeklyTarget, workoutTypes, duration, days, timeSlot, equipment, dietary, injuries, injuryNote },
    { saving, online: isOnline }
  );

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const cacheKey = user ? cacheKeys.fitnessProfile(user.id) : null;
      let profile: FitnessProfile;
      try {
        profile = await getFitnessProfile();
        if (cacheKey) cacheSet(cacheKey, profile, cacheTTL.LONG).catch(() => undefined);
      } catch (err) {
        const cached = cacheKey ? await cacheGetStale<FitnessProfile>(cacheKey) : null;
        if (!cached) throw err;
        profile = cached;
      }
      setLoadFailed(false);
      setPrimaryGoal(LEGACY_GOALS[profile.primary_goal] ?? profile.primary_goal ?? '');
      const lvl = (profile.experience_level || 'beginner') as 'beginner' | 'intermediate' | 'advanced';
      setExperienceLevel(EXPERIENCE_LEVELS.some((l) => l.value === lvl) ? lvl : 'beginner');
      setYearsTraining(profile.years_training != null ? String(profile.years_training) : '');
      if (profile.target_weight_kg != null) {
        const display =
          weightUnit === 'kg' ? profile.target_weight_kg : kgToLbs(profile.target_weight_kg);
        setTargetWeight(fmtWeight(display));
      }
      const savedDays = readDays(profile.preferred_days);
      // Without a target of their own, the days they train are the target.
      setWeeklyTarget(profile.weekly_workout_target ?? (savedDays.length || 3));
      setWorkoutTypes(profile.preferred_workout_type ?? []);
      setDuration(profile.workout_duration_min ?? 45);
      setDays(savedDays);
      setTimeSlot(profile.preferred_time || '');
      const gear = readEquipment(profile.equipment_access);
      loadedEquipment.current = [...gear].sort().join(',');
      setEquipment(gear);
      setDietary(readDietary(profile.dietary_preferences));
      const hurt = readInjuries(profile.injuries, profile.injuries_other);
      setInjuries(hurt.picked);
      setInjuryNote(hurt.note);
    } catch (err) {
      if ((err as { status?: number })?.status) console.error('Failed to load fitness profile', err);
      setLoadFailed(true);
    } finally {
      setLoading(false);
      form.markLoaded();
    }
  };

  const toggle = (arr: string[], setArr: (v: string[]) => void, v: string) => {
    if (arr.includes(v)) setArr(arr.filter((x) => x !== v));
    else setArr([...arr, v]);
  };

  const save = async () => {
    if (!isOnline) {
      toast('You’re offline. Connect to save your fitness profile.', 'error');
      return;
    }
    if (loadFailed) {
      // Back online but the form never loaded: load it instead of saving defaults.
      load();
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const targetWeightKg = targetWeight
        ? weightUnit === 'kg'
          ? parseFloat(targetWeight)
          : lbsToKg(parseFloat(targetWeight))
        : null;

      const payload: FitnessProfileUpdate = {
        // Unset stays unset: the server merges, so leaving it out keeps the saved goal.
        primary_goal: primaryGoal || undefined,
        experience_level: experienceLevel,
        // null clears it; leaving it out would keep the old value (the server merges).
        years_training: yearsTraining ? parseInt(yearsTraining, 10) : null,
        target_weight_kg: targetWeightKg && !isNaN(targetWeightKg) ? targetWeightKg : null,
        weekly_workout_target: weeklyTarget,
        preferred_workout_type: workoutTypes,
        workout_duration_min: duration,
        preferred_days: readDays(days),
        preferred_time: timeSlot,
        equipment_access: [...equipment].sort().join(',') === loadedEquipment.current ? undefined : equipment.join(','),
        dietary_preferences: dietary,
        ...writeInjuries(injuries, injuryNote),
      };

      await updateFitnessProfile(payload);
      // The PUT answers with the stored row, not the flat profile, so the copy on the phone is merged here.
      if (user) {
        const before = await cacheGetStale<Record<string, unknown>>(cacheKeys.fitnessProfile(user.id)).catch(() => null);
        cacheSet(cacheKeys.fitnessProfile(user.id), { ...before, ...payload }, cacheTTL.LONG).catch(() => undefined);
      }
      form.markSaved();
    } catch (err: any) {
      console.error('Failed to save fitness profile', err);
      setSaveError(err?.message || 'Couldn’t save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.flexCenter, { backgroundColor: c.background }]}>
        <ActivityIndicator size="large" color={c.accent} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardSpace
        style={{ flex: 1 }}
      >
        {/* Sticky Header + Tabs */}
        <View style={{ paddingTop: insets.top + spacing.sm, backgroundColor: c.background }}>
          <View style={styles.headerRow}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={8}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
              style={[styles.backBtn, { backgroundColor: c.surface, borderColor: c.border }]}
            >
              <ChevronLeft size={22} color={c.text} />
            </PressableScale>
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: c.mutedText }]}>ACCOUNT</Text>
              <Text style={[styles.h1, { color: c.text }]}>Fitness Profile</Text>
            </View>
          </View>

          <View style={styles.tabsWrap}>
            <SegmentedControl<Tab>
              options={[
                { label: 'Goals', value: 'goals' },
                { label: 'Routine', value: 'preferences' },
                { label: 'Health', value: 'health' },
              ]}
              value={tab}
              onChange={setTab}
            />
          </View>
        </View>

        <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: spacing['3xl'] + insets.bottom }]}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable
            testID="fitness-profile-plan"
            onPress={() => router.push('/plan')}
            accessibilityRole="button"
            style={[styles.card, styles.planLink, { backgroundColor: c.accentSoft, borderColor: c.border }]}
          >
            <Text style={[styles.planLinkText, { color: c.text }]}>Your plan — calories, schedule and starter program — updates from these answers.</Text>
            <Text style={[styles.planLinkCta, { color: c.accent }]}>See your plan</Text>
          </Pressable>
          {tab === 'goals' ? (
            <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={[styles.fieldLabel, { color: c.mutedText }]}>PRIMARY GOAL</Text>
              <View style={styles.goalGrid}>
                {PRIMARY_GOALS.map((g) => {
                  const active = primaryGoal === g.value;
                  const Icon = g.icon;
                  return (
                    <PressableScale
                      key={g.value}
                      onPress={() => setPrimaryGoal(g.value)}
                      style={[
                        styles.goalCard,
                        {
                          backgroundColor: active ? `${c.primary}1A` : c.surface,
                          borderColor: active ? c.primary : c.border,
                        },
                      ]}
                    >
                      <Icon size={20} color={active ? c.accent : c.text} strokeWidth={1.8} />
                      <Text style={[styles.goalLabel, { color: active ? c.accent : c.text }]}>
                        {g.label}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>

              <Field
                label={`Target weight (${weightUnit})`}
                value={targetWeight}
                onChangeText={(v) => setTargetWeight(limitDecimals(v))}
                keyboardType="decimal-pad"
                placeholder="Optional"
                leading={<Target size={16} color={c.mutedText} strokeWidth={1.8} />}
              />

              <View style={{ gap: spacing.xs }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.fieldLabel, { color: c.mutedText }]}>WEEKLY TARGET</Text>
                  <Text style={[styles.fieldValue, { color: c.accent }]}>{weeklyTarget} / week</Text>
                </View>
                <View style={styles.stepperRow}>
                  {[1, 2, 3, 4, 5, 6, 7].map((n) => {
                    const active = weeklyTarget >= n;
                    return (
                      <Pressable
                        key={n}
                        onPress={() => setWeeklyTarget(n)}
                        style={[
                          styles.stepperDot,
                          {
                            backgroundColor: active ? c.primary : c.surface,
                            borderColor: active ? c.primary : c.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.stepperLabel,
                            { color: active ? c.primaryText : c.mutedText },
                          ]}
                        >
                          {n}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.fieldLabel, { color: c.mutedText }]}>TRAINING LEVEL</Text>
                <SegmentedControl
                  options={EXPERIENCE_LEVELS.map((l) => ({ label: l.label, value: l.value }))}
                  value={experienceLevel}
                  onChange={setExperienceLevel}
                />
              </View>

              <Field
                label="Years training"
                value={yearsTraining}
                onChangeText={(v) => setYearsTraining(v.replace(/[^0-9]/g, '').slice(0, 2))}
                keyboardType="number-pad"
                placeholder="0"
                leading={<Trophy size={16} color={c.mutedText} strokeWidth={1.8} />}
              />
            </View>
          ) : null}

          {tab === 'preferences' ? (
            <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.fieldLabel, { color: c.mutedText }]}>WORKOUT TYPES</Text>
                <View style={styles.chipRow}>
                  {WORKOUT_TYPES.map((w) => {
                    const active = workoutTypes.includes(w.value);
                    const Icon = w.icon;
                    return (
                      <PressableScale
                        key={w.value}
                        onPress={() => toggle(workoutTypes, setWorkoutTypes, w.value)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? `${c.primary}1A` : c.surface,
                            borderColor: active ? c.primary : c.border,
                          },
                        ]}
                      >
                        <Icon size={14} color={active ? c.accent : c.mutedText} strokeWidth={2} />
                        <Text style={[styles.chipText, { color: active ? c.accent : c.text }]}>
                          {w.label}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              </View>

              <View style={{ gap: spacing.xs }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.fieldLabel, { color: c.mutedText }]}>SESSION DURATION</Text>
                  <Text style={[styles.fieldValue, { color: c.accent }]}>{duration} min</Text>
                </View>
                <View style={styles.stepperRow}>
                  {durationOptions(duration).map((mins) => {
                    const active = duration === mins;
                    return (
                      <Pressable
                        key={mins}
                        onPress={() => setDuration(mins)}
                        style={[
                          styles.stepperPill,
                          {
                            backgroundColor: active ? c.primary : c.surface,
                            borderColor: active ? c.primary : c.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.stepperPillText,
                            { color: active ? c.primaryText : c.text },
                          ]}
                        >
                          {mins}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.fieldLabel, { color: c.mutedText }]}>AVAILABLE DAYS</Text>
                <View style={styles.dayRow}>
                  {DAYS.map((d) => {
                    const active = days.includes(d);
                    return (
                      <Pressable
                        key={d}
                        onPress={() => toggle(days, setDays, d)}
                        style={[
                          styles.dayPill,
                          {
                            backgroundColor: active ? c.primary : c.surface,
                            borderColor: active ? c.primary : c.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayText,
                            { color: active ? c.primaryText : c.text },
                          ]}
                        >
                          {dayLabel(d)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.fieldLabel, { color: c.mutedText }]}>PREFERRED TIME</Text>
                <View style={styles.timeRow}>
                  {TIME_SLOTS.map((ts) => {
                    const active = timeSlot === ts.value;
                    const Icon = ts.icon;
                    return (
                      <PressableScale
                        key={ts.value}
                        onPress={() => setTimeSlot(active ? '' : ts.value)}
                        style={[
                          styles.timeCard,
                          {
                            backgroundColor: active ? `${c.primary}1A` : c.surface,
                            borderColor: active ? c.primary : c.border,
                          },
                        ]}
                      >
                        <Icon size={18} color={active ? c.accent : c.text} strokeWidth={1.8} />
                        <Text style={[styles.timeLabel, { color: active ? c.accent : c.text }]}>
                          {ts.label}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              </View>

              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.fieldLabel, { color: c.mutedText }]}>EQUIPMENT</Text>
                <View style={styles.chipRow}>
                  {EQUIPMENT_OPTIONS.map((eq) => {
                    const active = equipment.includes(eq.value);
                    return (
                      <PressableScale
                        key={eq.value}
                        onPress={() => toggle(equipment, setEquipment, eq.value)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? `${c.primary}1A` : c.surface,
                            borderColor: active ? c.primary : c.border,
                          },
                        ]}
                      >
                        <Text style={[styles.chipText, { color: active ? c.accent : c.text }]}>
                          {eq.label}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              </View>
            </View>
          ) : null}

          {tab === 'health' ? (
            <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.fieldLabel, { color: c.mutedText }]}>DIET</Text>
                <View style={styles.chipRow}>
                  {DIETARY.map((d) => {
                    const active = dietary.includes(d);
                    return (
                      <PressableScale
                        key={d}
                        onPress={() => toggle(dietary, setDietary, d)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? `${c.primary}1A` : c.surface,
                            borderColor: active ? c.primary : c.border,
                          },
                        ]}
                      >
                        <Text style={[styles.chipText, { color: active ? c.accent : c.text }]}>{d}</Text>
                      </PressableScale>
                    );
                  })}
                </View>
              </View>

              <View style={{ gap: spacing.xs }}>
                <Text style={[styles.fieldLabel, { color: c.mutedText }]}>INJURIES / LIMITATIONS</Text>
                <View style={styles.chipRow}>
                  {INJURIES.map((i) => {
                    const active = injuries.includes(i.id);
                    return (
                      <PressableScale
                        key={i.id}
                        onPress={() => toggle(injuries, setInjuries, i.id)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: active }}
                        style={[styles.chip, { backgroundColor: active ? `${c.primary}1A` : c.surface, borderColor: active ? c.primary : c.border }]}
                      >
                        <Text style={[styles.chipText, { color: active ? c.accent : c.text }]}>{i.label}</Text>
                      </PressableScale>
                    );
                  })}
                </View>
                <View style={[styles.notesBox, { backgroundColor: c.surface, borderColor: c.border }]}>
                  <TextInput
                    value={injuryNote}
                    onChangeText={(v) => v.length <= 280 && setInjuryNote(v)}
                    placeholder="Anything else, for example a weak left wrist"
                    placeholderTextColor={c.mutedText}
                    multiline
                    textAlignVertical="top"
                    style={[styles.notesInput, { color: c.text }]}
                    maxLength={280}
                  />
                </View>
              </View>
            </View>
          ) : null}

          <View style={{ height: 100 }} />
        </ScrollView>
        <ScreenEdgeFade edge="top" inset={0} fade={16} />
        </View>

        <SaveBar status={form.status} onSave={save} error={saveError} />
      </KeyboardSpace>
      <ConfirmModal {...form.leave} />
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: spacing['3xl'],
    gap: spacing.md,
    paddingTop: spacing.sm,
  },
  flexCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.base,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  eyebrow: {
    fontFamily: t.weight.semibold,
    fontSize: t.size.xs,
    letterSpacing: t.tracking.eyebrow,
    textTransform: 'uppercase',
  },
  h1: {
    fontFamily: t.weight.extrabold,
    fontSize: t.size.h1,
    letterSpacing: t.tracking.tight,
    marginTop: 2,
  },
  tabsWrap: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.sm,
  },
  card: {
    marginHorizontal: spacing.base,
    padding: spacing.base,
    borderRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    gap: spacing.lg,
  },
  planLink: { gap: spacing.xs },
  planLinkText: { fontFamily: t.weight.medium, fontSize: 14, lineHeight: 20 },
  planLinkCta: { fontFamily: t.weight.semibold, fontSize: 15 },
  fieldLabel: {
    fontFamily: t.weight.semibold,
    fontSize: t.size.xs,
    letterSpacing: t.tracking.eyebrow,
    textTransform: 'uppercase',
  },
  fieldValue: {
    fontFamily: t.weight.bold,
    fontSize: t.size.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  goalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  goalCard: {
    minWidth: '30%',
    flexGrow: 1,
    flexBasis: 0,
    minHeight: 78,
    justifyContent: 'center',
    padding: spacing.sm,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: spacing.xs,
  },
  goalLabel: {
    fontFamily: t.weight.semibold,
    fontSize: t.size.xs,
    lineHeight: 16,
    textAlign: 'center',
  },
  stepperRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  stepperDot: {
    flex: 1,
    maxWidth: 48,
    height: 40,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperLabel: {
    fontFamily: t.weight.bold,
    fontSize: t.size.sm,
  },
  stepperPill: {
    flex: 1,
    height: 40,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperPillText: {
    fontFamily: t.weight.semibold,
    fontSize: t.size.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 38,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: {
    fontFamily: t.weight.semibold,
    fontSize: 13,
  },
  dayRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  dayPill: {
    flex: 1,
    height: 44,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: {
    fontFamily: t.weight.semibold,
    fontSize: t.size.xs,
  },
  timeRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  timeCard: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: spacing.xs,
  },
  timeLabel: {
    fontFamily: t.weight.semibold,
    fontSize: t.size.xs,
  },
  notesBox: {
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    minHeight: 80,
  },
  notesInput: {
    fontFamily: t.weight.regular,
    fontSize: t.size.body,
    minHeight: 60,
  },
});
