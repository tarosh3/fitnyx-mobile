import { fetchWithAuth } from '@/src/lib/api';
import type { FriendUser } from '@/src/lib/api/friends';
import { localDateKey } from '@/src/lib/api/workoutSessions';

// Mirrors backend internal/handlers/squad_handler.go.

export type SquadResult = 'hit' | 'missed' | 'skipped';

export interface SquadMember {
  user: FriendUser;
  me: boolean;
  captain: boolean;
  /** Dates trained this week (YYYY-MM-DD). */
  days: string[];
  done: boolean;
  /** false = joined mid-week: they count from Monday. */
  counts: boolean;
  /** I nudged them today. */
  nudged: boolean;
}

export interface Squad {
  id: string;
  name: string;
  goal_days: number;
  /** This week's Monday. */
  week: string;
  members: SquadMember[];
  /** Friends invited who haven't answered. */
  pending: FriendUser[];
  max_members: number;
  /** Everyone did their part this week. `streak` already includes it. */
  hit: boolean;
  streak: number;
  best: number;
  /** Finished weeks, oldest first (at most 8). */
  recent_weeks: { week: string; result: SquadResult }[];
}

export interface SquadInvite {
  squad_id: string;
  name: string;
  goal_days: number;
  from: FriendUser;
}

export interface SquadState {
  squad: Squad | null;
  invites: SquadInvite[];
}

/** Error codes the backend sends with 4xx answers. */
export type SquadErrorCode =
  | 'NAME' | 'GOAL' | 'NO_SQUAD' | 'INVITE_GONE' | 'NOT_MEMBER' | 'NO_USERNAME' | 'NOT_CAPTAIN'
  | 'NOT_FRIEND' | 'CANT_JOIN' | 'IN_SQUAD' | 'FULL' | 'ALREADY_DONE';

/** Every call answers with the squad as it is afterwards; weeks follow the user's local date. */
const call = (path: string, method = 'GET', body?: object): Promise<SquadState> =>
  fetchWithAuth(`/squads${path}?date=${localDateKey(new Date())}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });

export const getSquad = () => call('');
export const createSquad = (name: string, goalDays: number, friendIds: string[]) =>
  call('', 'POST', { name, goal_days: goalDays, user_ids: friendIds });
export const updateSquad = (change: { name?: string; goal_days?: number }) => call('', 'PATCH', change);
export const inviteToSquad = (friendIds: string[]) => call('/invites', 'POST', { user_ids: friendIds });
export const cancelSquadInvite = (userId: string) => call(`/invites/${userId}`, 'DELETE');
export const acceptSquad = (squadId: string) => call(`/${squadId}/accept`, 'POST');
export const declineSquad = (squadId: string) => call(`/${squadId}/decline`, 'POST');
export const leaveSquad = () => call('/leave', 'POST');
export const removeFromSquad = (userId: string) => call(`/members/${userId}`, 'DELETE');
export const nudgeInSquad = (userId: string) => call(`/members/${userId}/nudge`, 'POST');
