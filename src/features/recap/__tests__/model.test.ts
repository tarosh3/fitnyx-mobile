import type { ProgressDay } from '@/src/lib/api/progress';
import type { ReportData, ReportSet } from '@/src/lib/api/reports';
import { buildRecap, longestStreak, recapRange, recapYear, timeOfDay } from '../model';
import { daysSoFar, distanceFact, km, recapSlides, shortDate, summaryStats } from '../slides';

const set = (exercise_uuid: string, weight_kg: number | null, reps: number, extra: Partial<ReportSet> = {}): ReportSet => ({
  exercise_uuid, set_index: 0, reps, weight_kg, duration_sec: null, distance_m: null, rest_sec: null, rpe: null, is_warmup: false, is_pr: false, ...extra,
});

const local = (date: string, hour: number) => new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), hour).toISOString();

const data: Pick<ReportData, 'sessions' | 'roams' | 'exercises'> = {
  exercises: {
    sq: { title: 'Back Squat', tracking_type: 'weight_reps', primary_muscles: ['Quadriceps'] },
    bp: { title: 'Bench Press', tracking_type: 'weight_reps', primary_muscles: ['Chest'] },
    pu: { title: 'Pull Up', tracking_type: 'assisted_reps', primary_muscles: ['Lats'] },
  },
  sessions: [
    { id: 'a', name: 'Leg day', date: '2026-03-02', started_at: local('2026-03-02', 7), duration_sec: 3600, sets: [
      set('sq', 40, 10, { is_warmup: true }), set('sq', 100, 5), set('sq', 100, 6, { is_pr: true }), set('bp', 60, 8),
    ] },
    { id: 'b', name: 'Push', date: '2026-03-03', started_at: local('2026-03-03', 8), duration_sec: 2700, sets: [
      set('bp', 70, 5, { is_pr: true }), set('bp', 65, 8), set('pu', null, 8, { assist_kg: 20 }),
    ] },
    // Another year, ignored.
    { id: 'c', name: 'Old', date: '2025-12-31', started_at: local('2025-12-31', 7), duration_sec: 3600, sets: [set('sq', 200, 1)] },
  ],
  roams: [
    { date: '2026-03-04', started_at: local('2026-03-04', 6), type: 'run', name: null, distance_m: 12400, moving_time_sec: 4000, elapsed_time_sec: 4200, avg_pace_sec_per_km: 322, elevation_gain_m: 45, steps: 11000 },
    { date: '2026-07-10', started_at: local('2026-07-10', 18), type: 'cycle', name: 'Lake loop', distance_m: 30000, moving_time_sec: 4500, elapsed_time_sec: 5000, avg_pace_sec_per_km: null, elevation_gain_m: null, steps: null },
  ],
};

const days: ProgressDay[] = [
  { date: '2026-03-02', workouts: 1, workout_sec: 3600, volume_kg: 0, sets: 0, roams: 0, roam_sec: 0, distance_m: 0, kcal_burned: 300 },
  { date: '2026-07-10', workouts: 0, workout_sec: 0, volume_kg: 0, sets: 0, roams: 1, roam_sec: 0, distance_m: 0, kcal_burned: 500 },
  { date: '2025-12-31', workouts: 1, workout_sec: 0, volume_kg: 0, sets: 0, roams: 0, roam_sec: 0, distance_m: 0, kcal_burned: 999 },
];

describe('recap window', () => {
  it('offers this year in December and last year until 15 January', () => {
    expect(recapYear(new Date(2026, 11, 1))).toBe(2026);
    expect(recapYear(new Date(2027, 0, 15))).toBe(2026);
    expect(recapYear(new Date(2027, 0, 16))).toBeNull();
    expect(recapYear(new Date(2026, 10, 30))).toBeNull();
  });

  it('reads the year up to today, or the whole year once it’s over', () => {
    expect(recapRange(2026, new Date(2026, 11, 9))).toEqual({ from: '2026-01-01', to: '2026-12-09' });
    expect(recapRange(2026, new Date(2027, 0, 5))).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });
});

describe('buildRecap', () => {
  const r = buildRecap(2026, '2026-12-09', data, days);

  it('counts the year’s days, workouts and working sets only', () => {
    expect(r.activeDays).toBe(4);
    expect(r.workouts).toBe(2);
    expect(r.trainingSec).toBe(6300);
    expect(r.sets).toBe(6); // the warm-up doesn't count
    expect(r.prs).toBe(2);
    // 100×5 + 100×6 + 60×8 + 70×5 + 65×8; the assisted pull-up adds nothing.
    expect(r.volumeKg).toBe(500 + 600 + 480 + 350 + 520);
  });

  it('finds the heaviest set per lift, the go-to exercise and muscle', () => {
    expect(r.heaviest).toEqual([{ name: 'Back Squat', weightKg: 100, reps: 6 }, { name: 'Bench Press', weightKg: 70, reps: 5 }]);
    expect(r.favouriteExercise).toEqual({ name: 'Bench Press', sets: 3 });
    expect(r.topPart).toBe('Chest');
  });

  it('names a body part, never a raw muscle name', () => {
    const curls: typeof data = {
      sessions: [{ id: 'd', name: 'Arms', date: '2026-04-01', started_at: local('2026-04-01', 9), duration_sec: 1800, sets: [set('cu', 20, 10), set('cu', 20, 10)] }],
      roams: [],
      exercises: { cu: { title: 'Band Deep Curl', tracking_type: 'weight_reps', primary_muscles: ['outer bicep'] } },
    };
    expect(buildRecap(2026, '2026-12-09', curls, []).topPart).toBe('Arms');
  });

  it('adds up Roams by kind and keeps the longest', () => {
    expect(r.strideM).toBe(12400);
    expect(r.rideM).toBe(30000);
    expect(r.roamSec).toBe(8500);
    expect(r.elevationM).toBe(45);
    expect(r.steps).toBe(11000);
    expect(r.longestRoam).toEqual({ type: 'cycle', name: 'Lake loop', date: '2026-07-10', distanceM: 30000 });
  });

  it('works out habits and calories', () => {
    expect(r.kcal).toBe(800);
    expect(r.longestStreak).toBe(3); // 2–4 March
    expect(r.busiestMonth).toEqual({ month: 3, days: 3 });
    expect(r.favouriteWeekday).toBe(1); // 2 March 2026 is a Monday, first of the ties
    expect(r.timeOfDay).toBe('morning');
  });

  it('handles an empty year', () => {
    const empty = buildRecap(2026, '2026-12-09', { sessions: [], roams: [], exercises: {} }, []);
    expect(empty).toMatchObject({ activeDays: 0, longestStreak: 0, busiestMonth: null, favouriteWeekday: null, timeOfDay: null, longestRoam: null });
    expect(recapSlides(empty).map((s) => s.id)).toEqual(['intro']);
  });
});

describe('helpers', () => {
  it('counts streaks across months and ignores repeats', () => {
    expect(longestStreak(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-01', '2026-03-05'])).toBe(3);
    expect(longestStreak([])).toBe(0);
  });

  it('names the time of day', () => {
    expect(timeOfDay(local('2026-01-01', 5))).toBe('morning');
    expect(timeOfDay(local('2026-01-01', 12))).toBe('afternoon');
    expect(timeOfDay(local('2026-01-01', 21))).toBe('evening');
    expect(timeOfDay(local('2026-01-01', 23))).toBe('night');
  });

  it('formats', () => {
    expect(km(12400)).toBe('12.4');
    expect(km(123456)).toBe('123');
    expect(shortDate('2026-03-04')).toBe('4 Mar');
    expect(daysSoFar(2026, '2026-12-31')).toBe(365);
    expect(daysSoFar(2026, '2026-01-01')).toBe(1);
    expect(distanceFact({ strideM: 84390, rideM: 0 })).toBe('On foot alone, that’s 2.0 marathons');
    expect(distanceFact({ strideM: 1000, rideM: 30000 })).toBe('Your rides: 3.4× Everest, laid flat');
    expect(distanceFact({ strideM: 1000, rideM: 1000 })).toBeUndefined();
  });
});

describe('recapSlides', () => {
  const slides = recapSlides(buildRecap(2026, '2026-12-09', data, days));
  const byId = Object.fromEntries(slides.map((s) => [s.id, s]));

  it('shows every slide with something to say, ending on the summary', () => {
    expect(slides.map((s) => s.id)).toEqual(['intro', 'training', 'strength', 'roam', 'habits', 'summary']);
    expect(byId.intro.hero).toEqual({ value: '4', label: 'days you showed up' });
    expect(byId.intro.lines).toEqual(['That’s 1% of the year so far.']);
  });

  it('words the gym, strength and Roam slides', () => {
    expect(byId.training.stats).toEqual([{ label: 'Training', value: '2 h' }, { label: 'Sets', value: '6' }, { label: 'Lifted', value: '2.5 t' }]);
    expect(byId.training.lines).toEqual(['≈ an SUV lifted']); // 2,450 kg
    expect(byId.strength.hero).toEqual({ value: '2', label: 'personal records' });
    expect(byId.strength.lines).toEqual(['Back Squat · 100 kg × 6', 'Bench Press · 70 kg × 5', 'Your go-to: Bench Press, 3 sets', 'Most trained: chest']);
    expect(byId.roam.hero).toEqual({ value: '42.4', unit: 'km', label: 'over 2 Roams' });
    expect(byId.roam.lines).toEqual(['Longest: 30.0 km Ride on 10 Jul', 'Your rides: 3.4× Everest, laid flat', 'Climbed 45 m, about 15 floors']);
  });

  it('words habits and the share card', () => {
    expect(byId.habits.hero).toEqual({ value: '3', label: 'days in a row, your best streak' });
    expect(byId.habits.lines).toEqual(['Your day: Mondays', 'Mostly a morning person', 'Busiest month: March, 3 days']);
    expect(byId.habits.stats).toEqual([{ label: 'Burned', value: '800 kcal' }, { label: 'Steps on Roams', value: '11,000' }]);
    expect(summaryStats(buildRecap(2026, '2026-12-31', data, days)).map((s) => s.label)).toEqual(['Workouts', 'Roamed', 'Lifted', 'Records']);
  });

  it('leaves out the Roam slide without Roams', () => {
    const noRoams = recapSlides(buildRecap(2026, '2026-12-09', { ...data, roams: [] }, []));
    expect(noRoams.map((s) => s.id)).toEqual(['intro', 'training', 'strength', 'habits', 'summary']);
  });
});
