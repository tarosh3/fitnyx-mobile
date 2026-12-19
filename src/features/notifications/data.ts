import { type InfiniteData, useInfiniteQuery, useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo } from 'react';

import { useToast } from '@/src/features/workouts/ui/Toast';
import { useReturnRefresh } from '@/src/hooks/useReturnRefresh';
import { useServerBack } from '@/src/hooks/useServerBack';
import {
  clearReadNotifications, deleteNotification, getNotifications, markNotificationsRead, setNotificationRead, type NotificationList,
} from '@/src/lib/api/notifications';
import { cacheGetStale, cacheKeys, cacheSet, cacheTTL } from '@/src/lib/cache';
import { useAuth } from '@/src/providers/AuthProvider';

type Inbox = InfiniteData<NotificationList>;
/** quiet: marked read by opening it, so a failure (offline) isn't worth a message. */
type Change = { type: 'read'; id: string; read: boolean; quiet?: boolean } | { type: 'delete'; id: string } | { type: 'clearRead' } | { type: 'readAll' };

/** The badge counts the entire inbox, including older pages we haven't fetched. */
function apply(inbox: Inbox, change: Change): Inbox {
  let unread = change.type === 'readAll' ? 0 : inbox.pages[0].unread_count;
  const pages = inbox.pages.map((page) => {
    const notifications = page.notifications.flatMap((item) => {
      if ('id' in change && change.id !== item.id) return [item];
      if (change.type === 'clearRead') return item.read ? [] : [item];
      if (change.type === 'delete') {
        if (!item.read) unread--;
        return [];
      }
      const read = change.type === 'readAll' || change.read;
      if (item.read === read) return [item];
      if (change.type === 'read') unread += read ? -1 : 1;
      return [{ ...item, read }];
    });
    return { ...page, notifications };
  });
  pages[0].unread_count = Math.max(0, unread);
  return { ...inbox, pages };
}

function send(change: Change) {
  switch (change.type) {
    case 'read': return setNotificationRead(change.id, change.read);
    case 'delete': return deleteNotification(change.id);
    case 'readAll': return markNotificationsRead();
    case 'clearRead': return clearReadNotifications();
  }
}

/** Home and the inbox observe one per-account query. Only confirmed data is
 * saved offline. Pending changes are drawn on top, so a failed action drops
 * away without undoing another tap or a refresh. */
export function useNotifications() {
  const { user } = useAuth();
  const key = user ? cacheKeys.notifications(user.id) : null;
  const queryKey = useMemo(() => ['notifications', key], [key]);
  const client = useQueryClient();
  const toast = useToast();
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => getNotifications(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    // Navigation focus and return-from-background drive refreshes.
    enabled: false, retry: false, networkMode: 'always',
  });

  useEffect(() => {
    if (!key || client.getQueryData(queryKey)) return;
    let alive = true;
    cacheGetStale<NotificationList>(key).then((saved) => {
      if (alive && saved && !client.getQueryData(queryKey)) {
        client.setQueryData<Inbox>(queryKey, { pages: [saved], pageParams: [null] });
      }
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [client, key, queryKey]);

  const first = query.data?.pages[0];
  useEffect(() => {
    if (key && first) cacheSet(key, first, cacheTTL.SHORT).catch(() => undefined);
  }, [key, first]);

  const { refetch } = query;
  const refresh = useCallback(async () => {
    if (key) await refetch({ cancelRefetch: false });
  }, [key, refetch]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  useReturnRefresh(refresh);
  useServerBack(refresh, query.isError);

  const { mutate } = useMutation({
    mutationKey: queryKey, scope: { id: key ?? 'notifications' }, mutationFn: send, networkMode: 'always', retry: false,
    onSuccess: async (_, change) => {
      // A request started before the write could still return the deleted row.
      // Dropping it also drops what was new in it, so read again below.
      const interrupted = client.isFetching({ queryKey }) > 0;
      await client.cancelQueries({ queryKey });
      client.setQueryData<Inbox>(queryKey, (prev) => prev && apply(prev, change));
      if (interrupted || change.type === 'clearRead' || change.type === 'readAll') void refresh();
      if (change.type === 'delete') toast('Notification deleted', 'success');
      if (change.type === 'clearRead') toast('Read notifications cleared', 'success');
    },
    onError: (_, change) => {
      if (change.type === 'read' && change.quiet) return;
      toast(change.type === 'delete' ? 'Couldn’t delete this notification. Try again.' : 'Couldn’t update notifications. Try again.', 'error');
    },
  });
  const pending = useMutationState({
    filters: { mutationKey: queryKey, status: 'pending' },
    select: (m) => m.state.variables as Change,
  });
  const data = useMemo(() => {
    if (!query.data) return null;
    const { pages } = pending.reduce<Inbox>(apply, query.data);
    return { notifications: pages.flatMap((p) => p.notifications), unread_count: pages[0].unread_count };
  }, [pending, query.data]);

  return {
    data, refresh, change: mutate, loading: !data && query.isPending,
    failed: query.isError && !query.isFetchNextPageError,
    hasMore: query.hasNextPage, loadingMore: query.isFetchingNextPage, moreFailed: query.isFetchNextPageError,
    loadMore: () => query.fetchNextPage({ cancelRefetch: false }),
  };
}
