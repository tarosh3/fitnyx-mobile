import type { Squad, SquadErrorCode, SquadMember, SquadState } from '@/src/lib/api/squads';
import { weekStart } from '@/src/features/workouts/report/dates';
import { addDays } from '@/src/features/progress/range';

/** Mirrors backend internal/squad. */
export const MAX_MEMBERS = 5;
export const MAX_NAME = 30;
export const GOAL_CHOICES = [1, 2, 3, 4, 5, 6, 7];
export const DEFAULT_GOAL = 3;

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** First name, else @handle. */
export function shortName(m: Pick<SquadMember, 'user' | 'me'>): string {
  if (m.me) return 'You';
  return m.user.name?.trim().split(/\s+/)[0] || `@${m.user.username}`;
}

/**
 * The saved copy opened in a later week (offline on Monday): nobody has trained
 * yet, and last week's days must not show as this week's.
 */
export function forWeekOf(state: SquadState, today: string): SquadState {
  const week = weekStart(today);
  const s = state.squad;
  if (!s || s.week >= week) return state;
  return { ...state, squad: { ...s, week, hit: false, members: s.members.map((m) => ({ ...m, days: [], done: false, counts: true, nudged: false })) } };
}

export type DayCell = 'done' | 'today' | 'missed' | 'ahead';

/** Monday to Sunday for one member. */
export function dayCells(m: SquadMember, week: string, today: string): DayCell[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(week, i);
    if (m.days.includes(date)) return 'done';
    return date === today ? 'today' : date < today ? 'missed' : 'ahead';
  });
}

/** Days left to train this week, today included unless it's already counted. */
export function daysAhead(m: SquadMember, week: string, today: string): number {
  return dayCells(m, week, today).filter((d) => d === 'today' || d === 'ahead').length;
}

export const toGo = (m: SquadMember, goal: number) => Math.max(0, goal - m.days.length);

/** "Kapil", "Kapil and @raj", "3 others". */
function names(list: SquadMember[]): string {
  if (list.length > 2) return plural(list.length, 'teammate');
  return list.map(shortName).join(' and ');
}

export interface SquadStatus {
  title: string;
  line: string;
  done: number;
  total: number;
}

/**
 * Whose week the goal depends on (backend Judge): someone who joined mid-week
 * counts from Monday, unless the squad is too new to have two others who count.
 */
export function needed(s: Squad): SquadMember[] {
  const counting = s.members.filter((m) => m.counts);
  return counting.length < 2 ? s.members : counting;
}

/** The squad's week in two lines: how far, and what's needed next. */
export function squadStatus(s: Squad, today: string): SquadStatus {
  const must = needed(s);
  const total = must.length;
  const done = must.filter((m) => m.done).length;
  const base = { done, total };
  if (total < 2) {
    return {
      ...base, title: s.pending.length ? 'Waiting for your squad' : 'It takes two',
      line: s.pending.length ? `${plural(s.pending.length, 'friend')} invited. The goal starts when one joins.` : 'Invite a friend to start your weekly goal.',
    };
  }
  if (s.hit) return { ...base, title: 'Squad goal done!', line: s.members.every((m) => m.done) ? `Everyone trained ${plural(s.goal_days, 'day')}. A new week starts on Monday.` : 'This week counts. New members join in from Monday.' };
  const title = `${done} of ${total} done`;
  const me = s.members.find((m) => m.me);
  if (me && !must.includes(me)) return { ...base, title, line: 'You count from Monday. Days you train before then already show.' };
  if (me && !me.done) {
    const need = toGo(me, s.goal_days);
    const left = daysAhead(me, s.week, today);
    if (need > left) return { ...base, title, line: `${plural(need, 'day')} to go, but the week is nearly over. Train anyway and start fresh on Monday.` };
    return { ...base, title, line: `${plural(need, 'more day')} from you, ${plural(left, 'day')} left this week.` };
  }
  const behind = must.filter((m) => !m.done);
  return { ...base, title, line: behind.length ? `You did your part. Waiting for ${names(behind)}.` : 'You did your part.' };
}

/** A member's line under their name. */
export function memberLine(m: SquadMember, goal: number, isNeeded = m.counts): string {
  if (m.done) return `Done: ${plural(m.days.length, 'day')} trained`;
  const line = `${m.days.length} of ${plural(goal, 'day')}`;
  return isNeeded ? line : `${line} · counts from Monday`;
}

export const canNudge = (m: SquadMember, isNeeded = m.counts) => !m.me && !m.done && isNeeded;

export const spotsLeft = (s: Squad) => Math.max(0, s.max_members - s.members.length - s.pending.length);

const MESSAGES: Record<SquadErrorCode, string> = {
  NAME: 'Give your squad a name, up to 30 characters.',
  GOAL: 'Choose 1 to 7 days a week.',
  NO_SQUAD: 'You’re not in this squad any more.',
  INVITE_GONE: 'This invitation is no longer open.',
  NOT_MEMBER: 'They’re not in your squad any more.',
  NO_USERNAME: 'Pick a username first.',
  NOT_CAPTAIN: 'Only the captain can do that.',
  NOT_FRIEND: 'You can invite friends only.',
  CANT_JOIN: 'You can’t join this squad.',
  IN_SQUAD: 'You’re already in a squad. Leave it first to join another.',
  FULL: 'This squad is full.',
  ALREADY_DONE: 'They’ve already done their part this week.',
};

/** User-facing text for a failed call. No status = no connection. */
export function squadErrorMessage(error: unknown): string {
  const e = error as { status?: number; code?: string };
  if (!e?.status) return 'You’re offline. Try again when you’re connected.';
  if (e.code && e.code in MESSAGES) return MESSAGES[e.code as SquadErrorCode];
  if (e.status === 429) return 'Slow down a little. Try again in a while.';
  return 'Something went wrong. Try again.';
}
