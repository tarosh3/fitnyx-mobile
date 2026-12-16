import { fetchWithAuth } from '@/src/lib/api';
import type { FriendUser } from '@/src/lib/api/friends';

// Mirrors backend internal/handlers/notification_handler.go.

export type NotificationKind =
  | 'friend_request' | 'friend_accepted' | 'overtaken' | 'referral_joined' | 'referral_qualified'
  | 'post_props' | 'post_comment' | 'squad_invite' | 'squad_joined' | 'squad_nudge' | 'squad_hit';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  /** A friend, or someone who sent a request, so `name` is set when they have one (squad teammates: null unless friends). */
  actor: FriendUser;
  /** overtaken: { board: 'grit' | 'stride' | 'ride', period: 'w<monday>' }. post_props / post_comment: { post_id, post_kind, comment_id? }. squad_*: { squad: its name, left?: days }. */
  data: Record<string, string>;
  created_at: string;
  read: boolean;
}

export interface NotificationList {
  notifications: AppNotification[];
  unread_count: number;
  next_cursor?: string | null;
}

export async function getNotifications(before?: string | null): Promise<NotificationList> {
  return fetchWithAuth(before ? `/notifications?before=${encodeURIComponent(before)}` : '/notifications');
}

export async function markNotificationsRead(): Promise<void> {
  await fetchWithAuth('/notifications/read', { method: 'POST' });
}

export async function setNotificationRead(id: string, read: boolean): Promise<void> {
  await fetchWithAuth(`/notifications/${encodeURIComponent(id)}/read`, { method: read ? 'PUT' : 'DELETE' });
}

export async function deleteNotification(id: string): Promise<void> {
  await fetchWithAuth(`/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function clearReadNotifications(): Promise<void> {
  await fetchWithAuth('/notifications/read', { method: 'DELETE' });
}
