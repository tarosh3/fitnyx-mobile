export interface Dob { day: number; month: number; year: number } // month 0-11

export const MIN_AGE = 13;
export const MAX_AGE = 100;

export const daysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

/** The same date with its day moved into the month: 31 + Feb → 28 (or 29). */
export const clampDay = (d: Dob): Dob => ({ ...d, day: Math.min(d.day, daysInMonth(d.year, d.month)) });

/** Full years on `today` (a birthday later this year hasn't counted yet). */
export function ageOn(d: Dob, today: Date): number {
  const before = today.getMonth() < d.month || (today.getMonth() === d.month && today.getDate() < d.day);
  return today.getFullYear() - d.year - (before ? 1 : 0);
}

/** "2001-02-28" (or a longer ISO string), read as a calendar date, never through a timezone. */
export function parseDob(iso: string | null | undefined): Dob | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? clampDay({ year: +m[1], month: +m[2] - 1, day: +m[3] }) : null;
}

export const formatDob = (d: Dob) =>
  `${d.year}-${String(d.month + 1).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
