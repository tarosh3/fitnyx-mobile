import { beatsBest, blockDone, type Block, currentIndex, extraRowsAfterLog, nextInSuperset, nextSetNumber, nextUp, partnerWaits, pendingCount, pendingRows } from '../rows';

const bench = { uuid: 'bench', title: 'Bench Press', tracking_type: 'weight_reps' } as never;
const tread = { uuid: 'tread', title: 'Treadmill Run', tracking_type: 'cardio' } as never;
const log = (set: number, kg: number, reps: number) =>
  ({ id: `l${set}`, set_index: set, reps, weight_kg: kg, exercise_uuid: 'bench' }) as never;

const block = (over: Partial<Block>): Block => ({
  key: 'k', uuid: 'bench', planned: { target_sets: 3, target_reps: 10, target_weight_kg: 60 } as never,
  exercise: bench, logs: [], extraRows: 0, drafts: {}, last: { reps: 10, weightKg: 19 }, bestKg: 80, ...over,
});

describe('logger rows', () => {
  it('shows the planned sets, pre-filled from the routine target', () => {
    const rows = pendingRows(block({}));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ weightKg: 60, reps: 10 });
  });

  it('counts down as sets are logged and follows the last logged set', () => {
    const b = block({ logs: [log(1, 62.5, 8)] });
    expect(pendingCount(b)).toBe(2);
    expect(pendingRows(b)[0]).toMatchObject({ weightKg: 62.5, reps: 8 });
  });

  it('carries an edited row down to the rows below it', () => {
    const rows = pendingRows(block({ drafts: { 0: { reps: 12, weightKg: 50, assistKg: 0, durationSec: 0, distanceM: 0 } } }));
    expect(rows[1]).toMatchObject({ reps: 12, weightKg: 50 });
  });

  it('adds and removes rows', () => {
    expect(pendingCount(block({ extraRows: 1 }))).toBe(4);
    expect(pendingCount(block({ logs: [log(1, 60, 10)], extraRows: -2 }))).toBe(0);
  });

  it('uses up an added row when it is logged, so no new empty row appears', () => {
    // Planned 3 sets, all logged, then "+ Add set": one row. Ticking it leaves none.
    const before = block({ logs: [log(1, 60, 10), log(2, 60, 10), log(3, 65, 10)], extraRows: 1 });
    expect(pendingCount(before)).toBe(1);
    const after = { ...before, logs: [...before.logs, log(4, 65, 10)], extraRows: extraRowsAfterLog(before) };
    expect(pendingCount(after)).toBe(0);
    // Within the target the planned rows count down on their own.
    const early = block({ logs: [log(1, 60, 10)], extraRows: 1 });
    expect(extraRowsAfterLog(early)).toBe(1);
    expect(extraRowsAfterLog(block({ planned: null, extraRows: 2 }))).toBe(1);
  });

  it('calls a set a record only above a known all-time best', () => {
    expect(beatsBest({ bestKg: 42.5 }, 45)).toBe(true);
    expect(beatsBest({ bestKg: 45 }, 45)).toBe(false);
    expect(beatsBest({ bestKg: null }, 45)).toBe(false);
    expect(beatsBest({ bestKg: 42.5 }, null)).toBe(false);
  });

  it('gives exercises added mid-workout their own rows', () => {
    expect(pendingCount(block({ planned: null, exercise: tread, extraRows: 1 }))).toBe(1);
  });

  it('is done when every row is logged', () => {
    expect(blockDone(block({ logs: [log(1, 60, 10), log(2, 60, 10), log(3, 60, 10)] }))).toBe(true);
    expect(blockDone(block({}))).toBe(false);
  });

  it('numbers new sets after the highest logged one', () => {
    expect(nextSetNumber([{ set_index: 1 }, { set_index: 3 }])).toBe(4);
    expect(nextSetNumber([])).toBe(1);
  });
});

describe('a superset takes turns', () => {
  const a = (n: number) => block({ key: 'a', superset: 1, logs: Array.from({ length: n }, (_, i) => log(i + 1, 60, 10)) });
  const b = (n: number) => block({ key: 'b', superset: 1, logs: Array.from({ length: n }, (_, i) => log(i + 1, 40, 12)) });
  const alone = block({ key: 'c' });

  it('goes A1, B1, then rest, A2, B2, then rest', () => {
    expect(currentIndex([a(0), b(0), alone])).toBe(0);
    expect(partnerWaits([a(0), b(0), alone], 0)).toBe(true); // logging A1: straight on to B1
    expect(currentIndex([a(1), b(0), alone])).toBe(1);
    expect(partnerWaits([a(1), b(0), alone], 1)).toBe(false); // logging B1 ends the round: rest
    expect(currentIndex([a(1), b(1), alone])).toBe(0);
    expect(currentIndex([a(3), b(3), alone])).toBe(2);
  });

  it('rests normally once the partner has no sets left', () => {
    const short = block({ key: 'b', superset: 1, planned: { target_sets: 1 } as never, logs: [log(1, 40, 12)] });
    expect(partnerWaits([a(1), short], 0)).toBe(false);
    expect(currentIndex([a(1), short])).toBe(0);
  });

  it('starts from either side', () => {
    expect(partnerWaits([a(0), b(0)], 1)).toBe(true);
    expect(currentIndex([a(0), b(1)])).toBe(0);
  });

  it('stays with the superset the user opened, until it is done', () => {
    const open = [alone, a(0), b(0)]; // `alone` comes first and isn't finished
    expect(nextInSuperset(open, 1, log(1, 60, 10))).toBe(2);
    expect(nextInSuperset([alone, a(1), b(0)], 2, log(1, 60, 10))).toBe(1);
    expect(nextInSuperset([alone, a(3), b(2)], 2, log(3, 60, 10))).toBeNull();
    expect(nextInSuperset(open, 0, log(1, 60, 10))).toBeNull();
  });

  it('says the partner is next', () => {
    expect(nextUp([a(1), b(0)], () => 'x')).toBe('Bench Press · set 1 · x');
    expect(nextUp([a(3), b(3)], () => 'x')).toBeNull();
    expect(nextUp([a(1), b(1)], () => 'x', 1)).toBe('Bench Press · set 2 · x'); // the one on screen
    expect(nextUp([a(1), b(3)], () => 'x', 1)).toBe('Bench Press · set 2 · x'); // it's done: the one that isn't
    expect(partnerWaits([alone, alone], 0)).toBe(false);
  });
});
