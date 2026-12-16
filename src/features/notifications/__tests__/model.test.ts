import type { AppNotification } from '@/src/lib/api/notifications';
import { groupNotifications, notificationTarget, notificationText, sinceLabel } from '../model';

const note = (over: Partial<AppNotification>): AppNotification => ({
  id: '1', kind: 'friend_request', actor: { id: 'a', username: 'kapil', name: 'Kapil Sharma', avatar_url: '' },
  data: {}, created_at: '2026-10-22T10:00:00Z', read: false, ...over,
});

describe('notifications model', () => {
  it('words each kind and knows where it leads', () => {
    expect(notificationText(note({}))).toBe('Kapil Sharma wants to be friends');
    expect(notificationTarget(note({}))).toBe('/friends?tab=requests');
    expect(notificationText(note({ kind: 'friend_accepted', actor: { id: 'a', username: 'kapil', name: null, avatar_url: '' } })))
      .toBe('@kapil accepted your friend request');
    const passed = note({ kind: 'overtaken', data: { board: 'stride', period: 'w2026-10-19' } });
    expect(notificationText(passed)).toBe('Kapil Sharma passed you on Stride this week');
    expect(notificationTarget(passed)).toBe('/arena?board=stride');
  });

  it('words squad news and opens the squad', () => {
    const squad = (kind: AppNotification['kind'], left = '2') => note({ kind, data: { squad: 'Crew', left } });
    expect(notificationText(squad('squad_invite'))).toBe('Kapil Sharma invited you to join Crew');
    expect(notificationText(squad('squad_joined'))).toBe('Kapil Sharma joined Crew');
    expect(notificationText(squad('squad_nudge'))).toBe('Kapil Sharma nudged you. Crew needs 2 more days from you');
    expect(notificationText(squad('squad_nudge', '1'))).toBe('Kapil Sharma nudged you. Crew needs 1 more day from you');
    expect(notificationText(squad('squad_hit'))).toBe('Kapil Sharma completed the last day. Crew hit this week’s goal!');
    expect(notificationTarget(squad('squad_hit'))).toBe('/squads');
  });

  it('words props and comments on a post and opens it', () => {
    const props = note({ kind: 'post_props', data: { post_id: 'p1', post_kind: 'roam' } });
    expect(notificationText(props)).toBe('Kapil Sharma gave props to your Roam');
    expect(notificationTarget(props)).toBe('/post/p1');
    const comment = note({ kind: 'post_comment', data: { post_id: 'p2', post_kind: 'workout', comment_id: 'c1' } });
    expect(notificationText(comment)).toBe('Kapil Sharma commented on your workout');
    expect(notificationTarget(comment)).toBe('/post/p2');
  });

  it('labels how long ago', () => {
    const now = new Date('2026-10-22T12:00:00Z');
    expect(sinceLabel('2026-10-22T11:59:30Z', now)).toBe('now');
    expect(sinceLabel('2026-10-22T11:55:00Z', now)).toBe('5m');
    expect(sinceLabel('2026-10-22T09:00:00Z', now)).toBe('3h');
    expect(sinceLabel('2026-10-20T12:00:00Z', now)).toBe('2d');
    expect(sinceLabel('2026-10-01T12:00:00Z', now)).toBe('1 Oct');
  });
});

it('groups by local calendar boundaries and keeps only matching sections', () => {
  const now = new Date(2026, 10, 1, 0, 5);
  const notes = [0, 1, 6, 7].map((days) => note({
    created_at: new Date(2026, 10, 1 - days, 0, 1).toISOString(),
    read: days > 1, kind: days === 1 ? 'squad_invite' : 'post_comment',
  }));
  expect(groupNotifications(notes, 'all', now).map((g) => g.title)).toEqual(['Today', 'Yesterday', 'Last 7 days', 'Earlier']);
  expect(groupNotifications(notes, 'unread', now)).toHaveLength(2);
  expect(groupNotifications(notes, 'invites', now)).toEqual([{ title: 'Yesterday', data: [notes[1]] }]);
});
