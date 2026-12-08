import { ACTIVITY_LABEL } from '@/src/features/roam/components/ActivityTypeIcon';
import { volumeFact } from '@/src/features/share/cardData';
import type { Recap, TimeOfDay } from './model';

// What each recap slide says. Slides with nothing to show are left out
// (no Roams = no Roam slide), and a year with nothing logged gets one slide.

export type SlideId = 'intro' | 'training' | 'strength' | 'roam' | 'habits' | 'summary';

export interface RecapStat {
  label: string;
  value: string;
}

export interface RecapSlide {
  id: SlideId;
  kicker: string;
  hero: { value: string; unit?: string; label: string };
  lines: string[];
  stats: RecapStat[];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = MONTHS.map((m) => m.slice(0, 3));
const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const TIME_LINE: Record<TimeOfDay, string> = {
  morning: 'Mostly a morning person',
  afternoon: 'Afternoons were your time',
  evening: 'An evening trainer, mostly',
  night: 'A true night owl',
};
const MARATHON_M = 42195;
const EVEREST_M = 8849;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
export const num = (n: number) => Math.round(n).toLocaleString('en-IN');

/** 1234 m → "1.2", 12345 → "12.3", 123456 → "123". */
export function km(m: number): string {
  const k = m / 1000;
  return k >= 100 ? num(k) : k.toFixed(1);
}

/** "42 h" or "35 min". */
export function hours(sec: number): string {
  return sec >= 3600 ? `${num(sec / 3600)} h` : `${Math.round(sec / 60)} min`;
}

/** "54.3 t" or "820 kg". */
export function tonnes(kg: number): string {
  return kg >= 1000 ? `${(kg / 1000).toFixed(1)} t` : `${num(kg)} kg`;
}

/** "3 Mar" from YYYY-MM-DD. */
export function shortDate(d: string): string {
  return `${+d.slice(8, 10)} ${SHORT_MONTHS[+d.slice(5, 7) - 1]}`;
}

/** Days from 1 Jan to `to`, both counted. */
export function daysSoFar(year: number, to: string): number {
  return Math.round((Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) - Date.UTC(year, 0, 1)) / 86400000) + 1;
}

/** A playful line for distance: marathons on foot, Everests by bike. */
export function distanceFact(r: Pick<Recap, 'strideM' | 'rideM'>): string | undefined {
  if (r.strideM >= MARATHON_M) return `On foot alone, that’s ${(r.strideM / MARATHON_M).toFixed(1)} marathons`;
  if (r.rideM >= EVEREST_M) return `Your rides: ${(r.rideM / EVEREST_M).toFixed(1)}× Everest, laid flat`;
  return undefined;
}

export function recapSlides(r: Recap): RecapSlide[] {
  if (r.activeDays === 0) {
    return [{
      id: 'intro', kicker: `${r.year} IN FITNYX`, hero: { value: '0', label: 'days logged so far' },
      lines: ['Log a workout or a Roam and your year starts here.'], stats: [],
    }];
  }
  const slides: RecapSlide[] = [];
  const share = Math.round((r.activeDays / daysSoFar(r.year, r.to)) * 100);
  slides.push({
    id: 'intro', kicker: `${r.year} IN FITNYX`, hero: { value: num(r.activeDays), label: r.activeDays === 1 ? 'day you showed up' : 'days you showed up' },
    lines: [share >= 1 ? `That’s ${share}% of the year${r.to.endsWith('12-31') ? '' : ' so far'}.` : 'Every year starts with one day.'],
    stats: [],
  });

  if (r.workouts > 0) {
    const fact = volumeFact(r.volumeKg);
    slides.push({
      id: 'training', kicker: 'IN THE GYM', hero: { value: num(r.workouts), label: r.workouts === 1 ? 'workout' : 'workouts' },
      lines: fact ? [fact] : [],
      stats: [
        { label: 'Training', value: hours(r.trainingSec) },
        { label: 'Sets', value: num(r.sets) },
        ...(r.volumeKg > 0 ? [{ label: 'Lifted', value: tonnes(r.volumeKg) }] : []),
      ],
    });
  }

  if (r.sets > 0 && (r.prs > 0 || r.heaviest.length || r.favouriteExercise)) {
    const lines = r.heaviest.map((l) => `${l.name} · ${l.weightKg} kg × ${l.reps}`);
    if (r.favouriteExercise) lines.push(`Your go-to: ${r.favouriteExercise.name}, ${plural(r.favouriteExercise.sets, 'set')}`);
    if (r.topMuscle) lines.push(`Most trained: ${r.topMuscle.toLowerCase()}`);
    slides.push({
      id: 'strength', kicker: 'STRONGER',
      hero: r.prs > 0 ? { value: num(r.prs), label: r.prs === 1 ? 'personal record' : 'personal records' }
        : { value: num(r.favouriteExercise?.sets ?? r.sets), label: r.favouriteExercise ? `sets of ${r.favouriteExercise.name}` : 'sets' },
      lines,
      stats: [],
    });
  }

  if (r.roams > 0) {
    const lines: string[] = [];
    if (r.longestRoam) lines.push(`Longest: ${km(r.longestRoam.distanceM)} km ${ACTIVITY_LABEL[r.longestRoam.type]} on ${shortDate(r.longestRoam.date)}`);
    const fact = distanceFact(r);
    if (fact) lines.push(fact);
    if (r.elevationM >= 30) lines.push(`Climbed ${num(r.elevationM)} m, about ${num(r.elevationM / 3)} floors`);
    slides.push({
      id: 'roam', kicker: 'ON THE MOVE', hero: { value: km(r.strideM + r.rideM), unit: 'km', label: `over ${plural(r.roams, 'Roam')}` },
      lines,
      stats: [
        ...(r.strideM > 0 ? [{ label: 'Stride', value: `${km(r.strideM)} km` }] : []),
        ...(r.rideM > 0 ? [{ label: 'Ride', value: `${km(r.rideM)} km` }] : []),
        { label: 'Moving', value: hours(r.roamSec) },
      ],
    });
  }

  const habit: string[] = [];
  if (r.favouriteWeekday != null) habit.push(`Your day: ${WEEKDAYS[r.favouriteWeekday]}`);
  if (r.timeOfDay) habit.push(TIME_LINE[r.timeOfDay]);
  if (r.busiestMonth) habit.push(`Busiest month: ${MONTHS[r.busiestMonth.month - 1]}, ${plural(r.busiestMonth.days, 'day')}`);
  slides.push({
    id: 'habits', kicker: 'YOUR RHYTHM', hero: { value: num(r.longestStreak), label: r.longestStreak === 1 ? 'day, your longest streak' : 'days in a row, your best streak' },
    lines: habit,
    stats: [
      ...(r.kcal > 0 ? [{ label: 'Burned', value: `${num(r.kcal)} kcal` }] : []),
      ...(r.steps > 0 ? [{ label: 'Steps on Roams', value: num(r.steps) }] : []),
    ],
  });

  slides.push({ id: 'summary', kicker: `MY ${r.year}`, hero: { value: num(r.activeDays), label: 'active days' }, lines: [], stats: summaryStats(r) });
  return slides;
}

/** The share card's grid: up to four of the year's biggest numbers. */
export function summaryStats(r: Recap): RecapStat[] {
  const out: RecapStat[] = [];
  if (r.workouts > 0) out.push({ label: 'Workouts', value: num(r.workouts) });
  if (r.strideM + r.rideM > 0) out.push({ label: 'Roamed', value: `${km(r.strideM + r.rideM)} km` });
  if (r.volumeKg > 0) out.push({ label: 'Lifted', value: tonnes(r.volumeKg) });
  if (r.prs > 0) out.push({ label: 'Records', value: num(r.prs) });
  if (r.longestStreak > 1) out.push({ label: 'Best streak', value: `${num(r.longestStreak)} days` });
  if (r.trainingSec + r.roamSec > 0) out.push({ label: 'Moving', value: hours(r.trainingSec + r.roamSec) });
  return out.slice(0, 4);
}
