import * as fs from 'fs';
import * as path from 'path';

const mockSave = jest.fn(async (..._a: unknown[]) => ({}));
jest.mock('@kingstinct/react-native-healthkit', () => ({ saveWorkoutSample: (...a: unknown[]) => mockSave(...a) }), { virtual: true });

import { ACTIVITY_TYPE, healthBackend, workoutSamples } from '@/src/lib/health/backend.ios';

const start = new Date('2026-12-10T06:00:00Z');
const end = new Date('2026-12-10T06:30:00Z');

beforeEach(() => mockSave.mockClear());

describe('Apple Health workout export', () => {
  // The native call rejects anything but the enum's number; 'Running' failed
  // every export without a sound.
  it('sends the activity type as HealthKit’s number, with distance and energy samples', async () => {
    await healthBackend.saveWorkout({ kind: 'running', start, end, distanceM: 5000, energyKcal: 320 });
    const [type, samples, s, e, totals] = mockSave.mock.calls[0];
    expect(type).toBe(37);
    expect(typeof type).toBe('number');
    expect(s).toBe(start);
    expect(e).toBe(end);
    expect(totals).toEqual({ distance: 5000, energyBurned: 320 });
    expect(samples).toEqual([
      { quantityType: 'HKQuantityTypeIdentifierDistanceWalkingRunning', quantity: 5000, unit: 'm', startDate: start, endDate: end },
      { quantityType: 'HKQuantityTypeIdentifierActiveEnergyBurned', quantity: 320, unit: 'kcal', startDate: start, endDate: end },
    ]);
  });

  it('uses cycling distance for rides and no distance for strength', () => {
    expect(workoutSamples({ kind: 'cycling', start, end, distanceM: 12000 })[0].quantityType).toBe('HKQuantityTypeIdentifierDistanceCycling');
    expect(workoutSamples({ kind: 'strength', start, end, distanceM: 10, energyKcal: 200 }).map((x) => x.quantityType))
      .toEqual(['HKQuantityTypeIdentifierActiveEnergyBurned']);
    expect(workoutSamples({ kind: 'walking', start, end })).toEqual([]);
  });

  // Our numbers must be the library's WorkoutActivityType values.
  it('matches the library’s WorkoutActivityType enum', () => {
    const file = path.join(process.cwd(), 'node_modules/@kingstinct/react-native-healthkit/src/generated/healthkit.generated.ts');
    const src = fs.readFileSync(file, 'utf8');
    const body = src.slice(src.indexOf('export enum WorkoutActivityType {'));
    const enumBody = body.slice(0, body.indexOf('}'));
    const value = (name: string) => Number(new RegExp(`\\b${name} = (\\d+)`).exec(enumBody)?.[1]);
    expect(ACTIVITY_TYPE).toEqual({
      running: value('running'),
      walking: value('walking'),
      cycling: value('cycling'),
      strength: value('traditionalStrengthTraining'),
      other: value('other'),
    });
  });
});
