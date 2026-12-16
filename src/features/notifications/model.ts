import { BOARD_LABEL } from '@/src/features/arena/model';
import type { ArenaBoardKind } from '@/src/lib/api/arena';
import type { AppNotification } from '@/src/lib/api/notifications';

export const who = (n: AppNotification) => n.actor.name?.trim() || `@${n.actor.username}`;
const postKind = (n: AppNotification) => (n.data.post_kind === 'roam' ? 'Roam' : 'workout');

/** The line shown for a notification. */
export function notificationText(n: AppNotification): string {
  switch (n.kind) {
    case 'friend_request': return `${who(n)} wants to be friends`;
    case 'friend_accepted': return `${who(n)} accepted your friend request`;
    case 'overtaken': {
      const board = BOARD_LABEL[n.data.board as ArenaBoardKind] ?? 'the Arena';
      return `${who(n)} passed you on ${board} this week`;
    }
    case 'referral_joined': return `${who(n)} used your referral code. Once they're active on 10 days, you earn a Spark`;
    case 'referral_qualified': return `${who(n)} reached 10 active days. You earned a Spark!`;
    case 'post_props': return `${who(n)} gave props to your ${postKind(n)}`;
    case 'post_comment': return `${who(n)} commented on your ${postKind(n)}`;
    case 'squad_invite': return `${who(n)} invited you to join ${n.data.squad}`;
    case 'squad_joined': return `${who(n)} joined ${n.data.squad}`;
    case 'squad_nudge': return `${who(n)} nudged you. ${n.data.squad} needs ${n.data.left === '1' ? '1 more day' : `${n.data.left} more days`} from you`;
    case 'squad_hit': return `${who(n)} completed the last day. ${n.data.squad} hit this week’s goal!`;
    default: return 'Something new in FitNyx';
  }
}

/** Where tapping it goes. */
export function notificationTarget(n: AppNotification): string {
  switch (n.kind) {
    case 'friend_request': return '/friends?tab=requests';
    case 'friend_accepted': return '/friends';
    case 'overtaken': return `/arena?board=${n.data.board ?? 'grit'}`;
    case 'referral_joined':
    case 'referral_qualified': return '/referrals';
    case 'post_props':
    case 'post_comment': return n.data.post_id ? `/post/${n.data.post_id}` : '/feed';
    case 'squad_invite':
    case 'squad_joined':
    case 'squad_nudge':
    case 'squad_hit': return '/squads';
    default: return '/notifications';
  }
}

/** "now", "5m", "3h", "2d", else "21 Oct". */
export function sinceLabel(iso: string, now = new Date()): string {
  const sec = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 1000);
  if (sec < 60) return 'now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h`;
  if (sec < 7 * 86400) return `${Math.floor(sec / 86400)}d`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export type InboxFilter = 'all' | 'unread' | 'invites';

export function groupNotifications(items: AppNotification[], filter: InboxFilter, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const week = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  const groups = new Map<string, AppNotification[]>();
  for (const n of items) {
    if (filter === 'unread' && n.read) continue;
    if (filter === 'invites' && n.kind !== 'friend_request' && n.kind !== 'squad_invite') continue;
    const date = new Date(n.created_at);
    const title = date >= today ? 'Today' : date >= yesterday ? 'Yesterday' : date >= week ? 'Last 7 days' : 'Earlier';
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title)!.push(n);
  }
  return Array.from(groups, ([title, data]) => ({ title, data }));
}
