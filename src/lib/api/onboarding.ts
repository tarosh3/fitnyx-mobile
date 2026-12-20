import { fetchWithAuth } from '@/src/lib/api';

export interface FitnessProfile {
  primary_goal: string;
  experience_level: string;
  workout_frequency: string;
  workout_location: string;
  injuries: string[];
  injuries_other?: string;
  preferred_intensity: string;
  motivations: string;
  equipment_access?: string;

  // Extended fields (post-onboarding edits via /fitness-profile)
  target_weight_kg?: number;
  weekly_workout_target?: number;
  preferred_workout_type?: string[];
  workout_duration_min?: number;
  preferred_days?: string[];
  preferred_time?: string;
  dietary_preferences?: string[];
  body_type?: string;
  years_training?: number;
}

export async function getFitnessProfile(): Promise<FitnessProfile> {
  return fetchWithAuth('/fitness-profile');
}

/** Left out = kept; null = cleared. */
export type FitnessProfileUpdate = Partial<Omit<FitnessProfile, 'target_weight_kg' | 'years_training'>> & { target_weight_kg?: number | null; years_training?: number | null };

export async function updateFitnessProfile(data: FitnessProfileUpdate): Promise<FitnessProfile> {
  return fetchWithAuth('/fitness-profile', {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export interface OnboardingData {
  user_id: string;
  username: string;
  dob: string | null;
  gender: string;
  weight_kg: number | null;
  height_cm: number | null;
  fitness_profile: FitnessProfile | null;
  onboarding_complete: boolean;
  current_step: number;
}

export interface OnboardingStatus {
  onboarding_complete: boolean;
}

export async function getOnboarding(): Promise<OnboardingData> {
  return fetchWithAuth('/onboarding');
}

export async function saveOnboardingStep(
  stepNumber: number,
  data: Record<string, unknown>
): Promise<OnboardingData> {
  return fetchWithAuth(`/onboarding/step/${stepNumber}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function completeOnboarding(): Promise<{ message: string }> {
  return fetchWithAuth('/onboarding/complete', {
    method: 'POST',
  });
}

export async function getOnboardingStatus(): Promise<OnboardingStatus> {
  return fetchWithAuth('/onboarding/status');
}
