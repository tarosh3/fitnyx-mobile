import type { Squad, SquadMember } from '@/src/lib/api/squads';
import { dayCells, daysAhead, forWeekOf, memberLine, needed, spotsLeft, squadErrorMessage, squadStatus } from '../model';

const member = (id: string, days: string[], over: Partial<SquadMember> = {}): SquadMember => ({
  user: { id, username: id, name: null, avatar_url: '' }, me: id === 'me', captain: false, days, done: days.length >= 3, counts: true, nudged: false, ...over,
});
const squad = (members: SquadMember[], over: Partial<Squad> = {}): Squad => ({
  id: 's', name: 'Crew', goal_days: 3, week: '2026-12-14', members, pending: [], max_members: 5, hit: false, streak: 0, best: 0, recent_weeks: [], ...over,
});
const D = ['2026-12-14', '2026-12-15', '2026-12-16'];
const WED = '2026-12-16';

it('marks trained, missed, today and coming days', () => {
  expect(dayCells(member('me', ['2026-12-14']), '2026-12-14', WED)).toEqual(['done', 'missed', 'today', 'ahead', 'ahead', 'ahead', 'ahead']);
  expect(daysAhead(member('me', ['2026-12-14']), '2026-12-14', WED)).toBe(5);
  expect(daysAhead(member('me', [WED]), '2026-12-14', WED)).toBe(4); // today already counted
});

describe('squadStatus', () => {
  it('needs two people', () => {
    expect(squadStatus(squad([member('me', [])]), WED).title).toBe('It takes two');
    const s = squadStatus(squad([member('me', [])], { pending: [member('a', []).user] }), WED);
    expect(s.line).toBe('1 friend invited. The goal starts when one joins.');
  });
  it('says what I still owe', () => {
    const s = squadStatus(squad([member('me', ['2026-12-14']), member('a', D)]), WED);
    expect(s).toMatchObject({ title: '1 of 2 done', line: '2 more days from you, 5 days left this week.' });
  });
  it('is honest when the goal is out of reach', () => {
    expect(squadStatus(squad([member('me', []), member('a', D)]), '2026-12-20').line).toMatch(/^3 days to go, but the week is nearly over/);
  });
  it('names who the squad waits for once I am done, not those who joined mid-week', () => {
    const s = squadStatus(squad([member('me', D), member('a', []), member('b', [], { counts: false })]), WED);
    expect(s.line).toBe('You did your part. Waiting for @a.');
  });
  it('counts only those the goal depends on', () => {
    const late = member('b', [WED], { counts: false });
    expect(squadStatus(squad([member('me', D), member('a', []), late]), WED).title).toBe('1 of 2 done');
    const meLate = squadStatus(squad([member('me', [WED], { counts: false }), member('a', []), member('b', D)]), WED);
    expect(meLate).toMatchObject({ title: '1 of 2 done', line: expect.stringMatching(/^You count from Monday/) });
    // Made mid-week: nobody has the whole week, so everyone is needed for a win.
    const fresh = squad([member('me', D, { counts: false }), late]);
    expect(squadStatus(fresh, WED)).toMatchObject({ title: '1 of 2 done', line: 'You did your part. Waiting for @b.' });
    expect(needed(fresh)).toHaveLength(2);
  });
  it('celebrates a finished week', () => {
    expect(squadStatus(squad([member('me', D), member('a', D)], { hit: true }), WED)).toMatchObject({ title: 'Squad goal done!', line: 'Everyone trained 3 days. A new week starts on Monday.' });
    const late = squad([member('me', D), member('a', D), member('b', [], { counts: false })], { hit: true });
    expect(squadStatus(late, WED).line).toBe('This week counts. New members join in from Monday.');
  });
});

it('never shows last week’s days as this week’s from a saved copy', () => {
  const saved = { squad: squad([member('me', D)], { hit: true }), invites: [] };
  expect(forWeekOf(saved, '2026-12-20')).toBe(saved);
  const next = forWeekOf(saved, '2026-12-21').squad!;
  expect(next).toMatchObject({ week: '2026-12-21', hit: false });
  expect(next.members[0]).toMatchObject({ days: [], done: false });
});

it('member line, free places and errors', () => {
  expect(memberLine(member('a', ['2026-12-14']), 3)).toBe('1 of 3 days');
  expect(memberLine(member('a', [], { counts: false }), 3)).toBe('0 of 3 days · counts from Monday');
  expect(spotsLeft(squad([member('me', []), member('a', [])], { pending: [member('b', []).user] }))).toBe(2);
  expect(squadErrorMessage({})).toMatch(/offline/);
  expect(squadErrorMessage({ status: 409, code: 'FULL' })).toBe('This squad is full.');
  expect(squadErrorMessage({ status: 500 })).toBe('Something went wrong. Try again.');
});
