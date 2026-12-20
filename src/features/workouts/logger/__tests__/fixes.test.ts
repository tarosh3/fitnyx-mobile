import { limitNote } from '@/src/features/workouts/ui/StepperSheet';
import { workoutXp } from '@/src/features/workouts/model';
import { restoreRows, toSaved } from '../rowStore';
import { setDone, type Block } from '../rows';

jest.mock('@/src/providers/ThemeProvider', () => ({ useTheme: () => ({ theme: 'dark' }) }));

const block = (over: Partial<Block>): Block => ({ uuid: 'a', planned: undefined, logs: [], extraRows: 0, drafts: {}, ...over }) as Block;

it('a set of 0 reps, 0 s and 0 m is not done', () => {
  expect(setDone({ reps: 0 })).toBe(false);
  expect(setDone({ reps: 1 })).toBe(true);
  expect(setDone({ duration_sec: 30 })).toBe(true);
});

it('a short workout earns by its length, only from 21 December 2026', () => {
  expect(workoutXp(76, 0, '2026-12-22T10:00:00Z')).toBe(38 + 6);
  expect(workoutXp(76, 0, '2026-12-01T10:00:00Z')).toBe(306);
  expect(workoutXp(600, 0, '2026-12-22T10:00:00Z')).toBe(350);
});

it('says the limit instead of quietly changing the number', () => {
  const f = { label: 'Weight', min: 0, max: 500, hint: 'kg' };
  expect(limitNote(f as never, '999')).toMatch(/500/);
  expect(limitNote(f as never, '80')).toBeNull();
});

it('puts unlogged numbers and extra rows back after a restart', () => {
  const before = [block({ uuid: 'a', extraRows: 2, drafts: { 0: { weight: '60' } as never } }), block({ uuid: 'b' })];
  const after = restoreRows([block({ uuid: 'b' }), block({ uuid: 'a' })], toSaved(before));
  expect(after.map((b) => b.uuid)).toEqual(['a', 'b']);
  expect(after[0].extraRows).toBe(2);
  expect(after[0].drafts[0]).toEqual({ weight: '60' });
});
