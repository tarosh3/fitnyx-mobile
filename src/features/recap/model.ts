import type { ProgressDay } from '@/src/lib/api/progress';
import type { ReportData, ReportRoam, ReportSession } from '@/src/lib/api/reports';
import { partLabel, partOfMuscle } from '@/src/features/workouts/model';

// The year recap ("Your 2026 in FitNyx"), worked out on the phone from one
// GET /reports/data read (every workout set and Roam of the year) plus
// GET /progress/daily for calories. Pure, so every number and line is tested.

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

export interface RecapLift {
  name: string;
  weightKg: number;
  reps: number;
}

export interface RecapRoam {
  type: ReportRoam['type'];
  name: string | null;
  date: string;
  distanceM: number;
}

export interface Recap {
  year: number;
  /** Through this local date (today, for the year still running). */
  to: string;
  activeDays: number;
  workouts: number;
  trainingSec: number;
  /** Weight × reps of working sets; assistance and warm-ups don't count. */
  volumeKg: number;
  sets: number;
  prs: number;
  /** The exercise with the most working sets. */
  favouriteExercise: { name: string; sets: number } | null;
  /** Up to three exercises, each by its heaviest working set (weight × reps exercises only). */
  heaviest: RecapLift[];
  /** Body part with the most working sets ("Arms"), never a raw muscle name like "outer bicep". */
  topPart: string | null;
  roams: number;
  /** Run + walk metres (the app's "Stride"). */
  strideM: number;
  rideM: number;
  roamSec: number;
  elevationM: number;
  longestRoam: RecapRoam | null;
  steps: number;
  kcal: number;
  /** Most consecutive active days. */
  longestStreak: number;
  busiestMonth: { month: number; days: number } | null;
  /** 0 = Sunday. */
  favouriteWeekday: number | null;
  timeOfDay: TimeOfDay | null;
}

/** The recap the app offers now: December → this year; 1–15 January → last year; else none. */
export function recapYear(now: Date): number | null {
  const m = now.getMonth();
  if (m === 11) return now.getFullYear();
  if (m === 0 && now.getDate() <= 15) return now.getFullYear() - 1;
  return null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The dates to read: 1 Jan → 31 Dec, or → today while the year is running. */
export function recapRange(year: number, now: Date): { from: string; to: string } {
  const end = `${year}-12-31`;
  const today = dateKey(now);
  return { from: `${year}-01-01`, to: today < end ? today : end };
}

/** Day number of a YYYY-MM-DD date (UTC, so no daylight-saving gaps). */
const dayNo = (d: string) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000);
const weekday = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();

export function longestStreak(dates: string[]): number {
  const days = [...new Set(dates)].map(dayNo).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  days.forEach((d, i) => {
    run = i > 0 && d === days[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

/** 5–11 morning, 12–16 afternoon, 17–21 evening, else night (local time). */
export function timeOfDay(iso: string): TimeOfDay {
  const h = new Date(iso).getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

/** The most frequent key; ties go to the one seen first. */
function mostCommon<T>(items: T[]): T | null {
  const counts = new Map<T, number>();
  let best: T | null = null;
  for (const it of items) {
    const n = (counts.get(it) ?? 0) + 1;
    counts.set(it, n);
    if (best === null || n > (counts.get(best) ?? 0)) best = it;
  }
  return best;
}

const working = (s: ReportSession['sets'][number]) => !s.is_warmup;

export function buildRecap(year: number, to: string, data: Pick<ReportData, 'sessions' | 'roams' | 'exercises'>, days: ProgressDay[]): Recap {
  const inYear = (d: string) => d.startsWith(`${year}-`) && d <= to;
  const sessions = data.sessions.filter((s) => inYear(s.date));
  const roams = data.roams.filter((r) => inYear(r.date));
  const dates = [...sessions.map((s) => s.date), ...roams.map((r) => r.date)];
  const active = [...new Set(dates)];

  let volumeKg = 0;
  let sets = 0;
  let prs = 0;
  const setsBy = new Map<string, number>();
  const heaviestBy = new Map<string, RecapLift>();
  const parts: string[] = [];
  for (const s of sessions) {
    for (const set of s.sets.filter(working)) {
      sets++;
      if (set.is_pr) prs++;
      const ex = data.exercises[set.exercise_uuid];
      setsBy.set(set.exercise_uuid, (setsBy.get(set.exercise_uuid) ?? 0) + 1);
      const part = (ex?.primary_muscles ?? []).map(partOfMuscle).find((x) => x && x !== 'cardio');
      if (part) parts.push(partLabel(part));
      const kg = set.weight_kg ?? 0;
      if (kg > 0 && set.reps > 0) {
        volumeKg += kg * set.reps;
        if (ex?.tracking_type === 'weight_reps') {
          const best = heaviestBy.get(set.exercise_uuid);
          if (!best || kg > best.weightKg || (kg === best.weightKg && set.reps > best.reps)) {
            heaviestBy.set(set.exercise_uuid, { name: ex.title, weightKg: kg, reps: set.reps });
          }
        }
      }
    }
  }
  const fav = [...setsBy.entries()].sort((a, b) => b[1] - a[1])[0];

  const longest = roams.reduce<ReportRoam | null>((m, r) => (!m || r.distance_m > m.distance_m ? r : m), null);
  const months = new Map<number, Set<string>>();
  for (const d of active) {
    const m = +d.slice(5, 7);
    months.set(m, (months.get(m) ?? new Set()).add(d));
  }
  const busiest = [...months.entries()].sort((a, b) => b[1].size - a[1].size || a[0] - b[0])[0];
  const starts = [...sessions.map((s) => s.started_at), ...roams.map((r) => r.started_at).filter((t): t is string => !!t)];
  const yearDays = days.filter((d) => inYear(d.date));

  return {
    year,
    to,
    activeDays: active.length,
    workouts: sessions.length,
    trainingSec: sessions.reduce((t, s) => t + s.duration_sec, 0),
    volumeKg: Math.round(volumeKg),
    sets,
    prs,
    favouriteExercise: fav && data.exercises[fav[0]] ? { name: data.exercises[fav[0]].title, sets: fav[1] } : null,
    heaviest: [...heaviestBy.values()].sort((a, b) => b.weightKg - a.weightKg).slice(0, 3),
    topPart: mostCommon(parts),
    roams: roams.length,
    strideM: roams.filter((r) => r.type !== 'cycle').reduce((t, r) => t + r.distance_m, 0),
    rideM: roams.filter((r) => r.type === 'cycle').reduce((t, r) => t + r.distance_m, 0),
    roamSec: roams.reduce((t, r) => t + r.moving_time_sec, 0),
    elevationM: Math.round(roams.reduce((t, r) => t + (r.elevation_gain_m ?? 0), 0)),
    longestRoam: longest ? { type: longest.type, name: longest.name, date: longest.date, distanceM: longest.distance_m } : null,
    steps: roams.reduce((t, r) => t + (r.steps ?? 0), 0),
    kcal: Math.round(yearDays.reduce((t, d) => t + (d.kcal_burned ?? 0), 0)),
    longestStreak: longestStreak(active),
    busiestMonth: busiest ? { month: busiest[0], days: busiest[1].size } : null,
    favouriteWeekday: mostCommon(active.map(weekday)),
    timeOfDay: mostCommon(starts.map(timeOfDay)),
  };
}
