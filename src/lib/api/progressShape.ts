import type { ProgressDaily, ProgressStrength, ProgressSummary } from '@/src/lib/api/progress';

// An OK answer is not always ours (a Wi-Fi sign-in page, a proxy, a stub), and
// whatever came back used to be saved on the phone. Screens read these fields
// without asking, so a copy without them crashed Home and Profile on every open.

type Fields = Record<string, unknown>;
const asFields = (value: unknown): Fields | null =>
  (typeof value === 'object' && value !== null ? (value as Fields) : null);

export const isProgressDaily = (value: unknown): value is ProgressDaily =>
  Array.isArray(asFields(value)?.days);

export const isProgressStrength = (value: unknown): value is ProgressStrength => {
  const v = asFields(value);
  return Array.isArray(v?.muscles) && Array.isArray(v?.lifts);
};

export const isProgressSummary = (value: unknown): value is ProgressSummary => {
  const v = asFields(value);
  const records = asFields(v?.records);
  return !!asFields(v?.streak) && !!asFields(v?.lifetime) && Array.isArray(records?.lifts) && Array.isArray(records?.efforts);
};

/** Passes a complete answer on; anything else counts as a failed load, so the last good copy stays. */
export function requireShape<T>(value: unknown, valid: (value: unknown) => value is T): T {
  if (!valid(value)) throw new Error('Incomplete answer from the server');
  return value;
}
