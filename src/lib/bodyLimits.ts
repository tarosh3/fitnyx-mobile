/** What the server accepts for a body entry. Mirrors backend internal/handlers/metric_handler.go: change both. */
export const BODY_LIMITS = { weightKg: [10, 500], heightCm: [50, 280], measureCm: [10, 250] } as const;

const outside = (v: number, [min, max]: readonly [number, number]) => v < min || v > max;

export interface BodyEntry {
  weight_kg?: number;
  height_cm?: number;
  measurements?: Record<string, number>;
}

/** Why this entry can't be saved, in the user's own units; null when it can. */
export function bodyEntryProblem(e: BodyEntry, weightUnit: 'kg' | 'lbs', heightUnit: 'cm' | 'ft', labels: Record<string, string> = {}): string | null {
  if (e.weight_kg != null && outside(e.weight_kg, BODY_LIMITS.weightKg)) {
    return weightUnit === 'kg' ? 'Weight must be between 10 and 500 kg.' : 'Weight must be between 22 and 1,102 lbs.';
  }
  if (e.height_cm != null && outside(e.height_cm, BODY_LIMITS.heightCm)) {
    return heightUnit === 'cm' ? 'Height must be between 50 and 280 cm.' : 'Height must be between 1 ft 8 in and 9 ft 2 in.';
  }
  for (const [key, v] of Object.entries(e.measurements ?? {})) {
    if (outside(v, BODY_LIMITS.measureCm)) return `${labels[key] ?? 'Each measurement'} must be between 10 and 250 cm.`;
  }
  return null;
}
