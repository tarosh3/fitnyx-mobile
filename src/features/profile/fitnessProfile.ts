/** Reads saved fitness-profile values into what the Fitness Profile screen shows, and back. Pure, tested. */

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const dayLabel = (d: string) => d.charAt(0).toUpperCase() + d.slice(1);

/**
 * Days as the server and onboarding write them ("mon"), in week order. This screen
 * used to save "Mon", so a profile can hold both: matching on one case hid the
 * other, and picking Mon + Fri made a five-day plan.
 */
export function readDays(saved: string[] | undefined): string[] {
  const set = new Set((saved ?? []).map((d) => d.trim().slice(0, 3).toLowerCase()));
  return DAYS.filter((d) => set.has(d));
}

/** What onboarding's "Where do you train?" saves, as the options this screen has. */
const EQUIPMENT_SETS: Record<string, string[]> = {
  full_gym: ['bodyweight', 'dumbbells', 'barbell', 'kettlebell', 'bands', 'machines', 'cardio_machine'],
  basic: ['bodyweight', 'dumbbells', 'bands'],
  mixed: ['bodyweight', 'dumbbells', 'bands', 'machines'],
  none: ['bodyweight'],
};

export function readEquipment(saved: string | undefined): string[] {
  const out: string[] = [];
  for (const part of (saved ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    for (const v of EQUIPMENT_SETS[part] ?? [part]) if (!out.includes(v)) out.push(v);
  }
  return out;
}

export const DIETARY = ['Vegetarian', 'Vegan', 'Non-Veg', 'Eggetarian', 'Keto', 'Pescatarian', 'No preference'];
const DIET_ALIASES: Record<string, string> = { veg: 'Vegetarian', 'non-vegetarian': 'Non-Veg', nonveg: 'Non-Veg', non_veg: 'Non-Veg', egg: 'Eggetarian' };

export function readDietary(saved: string[] | undefined): string[] {
  const out = (saved ?? []).map((d) => {
    const low = d.trim().toLowerCase();
    return DIET_ALIASES[low] ?? DIETARY.find((x) => x.toLowerCase() === low) ?? d;
  });
  return Array.from(new Set(out));
}

/** The ids onboarding saves; the plan avoids exercises by these, so they must never turn into free text. */
export const INJURIES = [
  { id: 'knee_pain', label: 'Knee pain' },
  { id: 'back_pain', label: 'Back pain' },
  { id: 'shoulder_pain', label: 'Shoulder pain' },
] as const;

/** Saved injuries as chips plus a note. Free text this screen used to save goes to the note, or to a chip if it names one. */
export function readInjuries(saved: string[] | undefined, other: string | undefined): { picked: string[]; note: string } {
  const picked: string[] = [];
  const note: string[] = other?.trim() ? [other.trim()] : [];
  for (const raw of saved ?? []) {
    const low = raw.trim().toLowerCase();
    if (!low || low === 'none' || low === 'other') continue;
    const hit = INJURIES.find((i) => low === i.id || low === i.label.toLowerCase() || low === i.id.split('_')[0]);
    if (hit) { if (!picked.includes(hit.id)) picked.push(hit.id); } else if (!note.includes(raw.trim())) note.push(raw.trim());
  }
  return { picked, note: note.join(', ') };
}

export function writeInjuries(picked: string[], note: string): { injuries: string[]; injuries_other: string } {
  const text = note.trim();
  const injuries = [...picked, ...(text ? ['other'] : [])];
  return { injuries: injuries.length ? injuries : ['none'], injuries_other: text };
}

/** The offered lengths plus the saved one, so a 20 from onboarding still shows as picked. */
export const durationOptions = (saved: number, offered = [15, 30, 45, 60, 75, 90]) =>
  offered.includes(saved) ? offered : [...offered, saved].sort((a, b) => a - b);
