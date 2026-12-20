import { BrandLoader } from '@/src/components/ui/BrandLoader';
import { Button } from '@/src/components/ui/Button';
import { SlowStartNote } from '@/src/components/ui/SlowStartNote';
import { OnboardingProgress } from './OnboardingProgress';
import { OnboardingArtContext } from './StepArtwork';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft, LogOut } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import {
  completeOnboarding,
  getOnboarding,
  OnboardingData,
  saveOnboardingStep,
} from '@/src/lib/api/onboarding';
import { updateProfile } from '@/src/lib/api/users';
import { supabase } from '@/src/lib/supabase';
import { useAuth } from '@/src/providers/AuthProvider';
import { useServerBack } from '@/src/hooks/useServerBack';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import { isAuthError } from '@/src/lib/api';
import { onboardingErrorMessage } from '@/src/features/onboarding/errorMessage';

import { WelcomeStep } from '@/src/features/onboarding/steps/WelcomeStep';
import { UsernameStep } from '@/src/features/onboarding/steps/UsernameStep';
import { DOBStep } from '@/src/features/onboarding/steps/DOBStep';
import { GenderStep } from '@/src/features/onboarding/steps/GenderStep';
import { HeightStep } from '@/src/features/onboarding/steps/HeightStep';
import { WeightStep } from '@/src/features/onboarding/steps/WeightStep';
import { GoalStep } from '@/src/features/onboarding/steps/GoalStep';
import { ExperienceStep } from '@/src/features/onboarding/steps/ExperienceStep';
import { FrequencyStep } from '@/src/features/onboarding/steps/FrequencyStep';
import { LocationStep } from '@/src/features/onboarding/steps/LocationStep';
import { InjuriesStep } from '@/src/features/onboarding/steps/InjuriesStep';
import { IntensityStep } from '@/src/features/onboarding/steps/IntensityStep';
import { MotivationStep } from '@/src/features/onboarding/steps/MotivationStep';
import { ScheduleStep } from '@/src/features/onboarding/steps/ScheduleStep';
import { resumeStepIndex } from '@/src/features/onboarding/resumeStep';
import { useToast } from '@/src/features/workouts/ui/Toast';

// id = the backend's step number (PUT /onboarding/step/:id). Schedule is 13 so
// older app versions keep their numbers; it is shown right after Frequency.
const STEPS = [
  { id: 0, title: 'Welcome', component: WelcomeStep },
  { id: 1, title: 'Username', component: UsernameStep },
  { id: 2, title: 'Date of Birth', component: DOBStep },
  { id: 3, title: 'Gender', component: GenderStep },
  { id: 4, title: 'Height', component: HeightStep },
  { id: 5, title: 'Weight', component: WeightStep },
  { id: 6, title: 'Your Goal', component: GoalStep },
  { id: 7, title: 'Experience', component: ExperienceStep },
  { id: 8, title: 'Frequency', component: FrequencyStep },
  { id: 13, title: 'Schedule', component: ScheduleStep },
  { id: 9, title: 'Location', component: LocationStep },
  { id: 10, title: 'Injuries', component: InjuriesStep },
  { id: 11, title: 'Intensity', component: IntensityStep },
  { id: 12, title: 'Motivation', component: MotivationStep },
];
const STEP_NUMBERS = STEPS.map((s) => s.id);

export function OnboardingFlow() {
  const router = useRouter();
  const palette = useThemeColors();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { signOut, markOnboardingComplete, profileUpdated } = useAuth();

  const [currentStep, setCurrentStep] = useState(0);
  const [onboardingData, setOnboardingData] = useState<OnboardingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [stepKey, setStepKey] = useState(0);
  // Couldn't load what was already answered. Showing the first step instead sent
  // people back to the start, as if their answers were lost (2026-12-19).
  const [loadFailed, setLoadFailed] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const data = await getOnboarding();
      if (data.onboarding_complete) {
        // Already done on another phone, or before a reinstall: straight to Home.
        markOnboardingComplete();
        router.replace('/');
        return;
      }
      setOnboardingData(data);
      setCurrentStep(resumeStepIndex(data.current_step, STEP_NUMBERS, !!data.fitness_profile?.preferred_days?.length));
      setLoading(false);
    } catch (error) {
      if (!isAuthError(error)) console.warn('Failed to load onboarding', error);
      setLoadFailed(true);
      setLoading(false);
    }
  }, []); // once per mount; router and markOnboardingComplete are read when it runs

  useEffect(() => { loadData(); }, [loadData]);
  useServerBack(loadData, loadFailed);

  const handleNext = async (stepData?: Record<string, unknown>) => {
    if (currentStep === 0) {
      setCurrentStep(1);
      setStepKey((k) => k + 1);
      return;
    }

    if (stepData && currentStep > 0) {
      setSaving(true);
      try {
        // Save to backend first — only sync Supabase metadata after backend succeeds
        // to avoid divergence if the backend rejects the change.
        // The name is part of the profile, not of the onboarding answers.
        const { first_name: firstName, ...answers } = stepData as Record<string, unknown> & { first_name?: string };
        const updated = await saveOnboardingStep(STEPS[currentStep].id, answers);
        if (firstName) {
          updateProfile({ first_name: firstName }).then((p) => { if (p?.id) profileUpdated(p); }).catch(() => undefined);
        }
        setOnboardingData(updated);

        if (currentStep === 1 && stepData.username) {
          supabase.auth
            .updateUser({
              data: {
                username: stepData.username,
              },
            })
            .catch(() => undefined);
        }
      } catch (error) {
        console.warn('Failed to save onboarding step', error);
        if (!isAuthError(error)) toast(onboardingErrorMessage(error), 'error');
        setSaving(false);
        return;
      }
      setSaving(false);
    }

    if (currentStep === STEPS.length - 1) {
      setSaving(true);
      try {
        await completeOnboarding();
        markOnboardingComplete();
        // Show what the answers turned into before Home.
        router.replace('/plan?welcome=1');
      } catch (error) {
        console.warn('Failed to complete onboarding', error);
        if (!isAuthError(error)) toast(onboardingErrorMessage(error), 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

    setCurrentStep((prev) => prev + 1);
    setStepKey((k) => k + 1);
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
      setStepKey((k) => k + 1);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
    } catch {
      toast('You’re offline. Connect to the internet to sign out.', 'error');
    }
  };

  const StepComponent = STEPS[currentStep].component;
  const showHeader = currentStep > 0;

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: palette.background }]}>
        <BrandLoader color={palette.accent} size="large" />
        <SlowStartNote />
      </View>
    );
  }

  if (loadFailed) {
    return (
      <View style={[styles.loading, styles.failed, { backgroundColor: palette.background }]}>
        <Text style={[styles.failedTitle, { color: palette.text }]}>Can’t reach FitNyx</Text>
        <Text style={[styles.failedText, { color: palette.mutedText }]}>
          Your saved answers are safe. We’ll carry on from where you left off as soon as we’re connected.
        </Text>
        <Button title="Try again" onPress={loadData} style={styles.failedButton} />
        <Pressable onPress={handleLogout} accessibilityRole="button" hitSlop={12}>
          <Text style={[styles.failedText, { color: palette.mutedText }]}>Sign out</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      {showHeader && (
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <View style={styles.headerRow}>
            <Pressable
              onPress={handleBack}
              disabled={saving} accessibilityRole="button" accessibilityLabel="Previous question"
              style={[styles.iconBtn, { backgroundColor: `${palette.text}08`, borderColor: palette.border }]}
            >
              <ChevronLeft size={18} color={palette.text} />
            </Pressable>

            <Text style={[styles.headerTitle, { color: palette.text }]}>{STEPS[currentStep].title}</Text>

            <Pressable
              onPress={handleLogout}
              disabled={saving} accessibilityRole="button" accessibilityLabel="Sign out"
              style={[styles.iconBtn, { backgroundColor: `${palette.text}08`, borderColor: palette.border }]}
            >
              <LogOut size={16} color={palette.mutedText} />
            </Pressable>
          </View>

          <OnboardingProgress step={currentStep} />
        </View>
      )}

      {/* Step content with animated transition */}
      <Animated.View
        key={stepKey}
        entering={FadeIn.duration(350).reduceMotion(ReduceMotion.System)}
        // Android draws edge-to-edge: lift each step's bottom button above the
        // system navigation bar.
        style={[styles.content, { paddingBottom: insets.bottom + 10 }, !showHeader && { paddingTop: insets.top + 16 }]}
      >
        <OnboardingArtContext.Provider value={STEPS[currentStep].id}><StepComponent onNext={handleNext} onBack={handleBack} data={onboardingData} saving={saving} /></OnboardingArtContext.Provider>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loading: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  failed: { gap: 14, padding: 32 },
  failedTitle: { fontSize: 22, fontWeight: '800', textAlign: 'center' },
  failedText: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  failedButton: { alignSelf: 'stretch', marginTop: 8 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  iconBtn: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  content: {
    flex: 1,
    padding: 16,
    paddingBottom: 10,
  },
});
