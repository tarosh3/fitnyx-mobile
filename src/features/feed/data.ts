import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getComments, getFeed, getMutes, getPost, getUserPosts, type FeedFilter, type Post, type PostAuthor, type PostComment, type PostPage } from '@/src/lib/api/posts';
import { useReturnRefresh } from '@/src/hooks/useReturnRefresh';
import { useServerBack } from '@/src/hooks/useServerBack';
import { cacheGetStale, cacheKeys, cacheSet } from '@/src/lib/cache';
import { onOfflineSync } from '@/src/lib/offline/syncEngine';
import { useAuth } from '@/src/providers/AuthProvider';
import { useSocialFeed } from './flag';
import { knownPost, onPostEvent, postedSince, reconcile, reconcileComments, reconcileSaved, setLiveOwner, tick, type PostEvent } from './live';
import { newestAt, pendingComment, refreshedPages, unseenCount, withPending, type LoadedPosts } from './model';
import { pendingPostChanges, type PendingPostChanges } from './queue';

function usePostEvents(onEvent: (e: PostEvent) => void) {
  const ref = useRef(onEvent);
  ref.current = onEvent;
  useEffect(() => onPostEvent((e) => ref.current(e)), []);
}

function applyEvent(posts: Post[], e: PostEvent): Post[] {
  if (e.hideAuthor) return posts.filter((p) => p.author.id !== e.hideAuthor);
  if (e.removed) return posts.filter((p) => p.id !== e.id);
  if (!e.patch || !posts.some((p) => p.id === e.id)) return posts;
  return posts.map((p) => (p.id === e.id ? { ...p, ...e.patch } : p));
}

/** Coming back to a list read this recently shows it as it is. */
const FRESH_MS = 30_000;

/** The signed-in user as a post author (for comments written on this phone). */
export function useMe(): PostAuthor | null {
  const { user, userProfile } = useAuth();
  return useMemo(() => {
    if (!user) return null;
    const name = [userProfile?.first_name, userProfile?.last_name].filter(Boolean).join(' ').trim();
    return { id: user.id, username: userProfile?.username ?? '', name: name || null, avatar_url: userProfile?.avatar_url ?? '' };
  }, [user, userProfile]);
}

export interface PostList {
  posts: Post[] | null;
  loading: boolean;
  /** The last refresh failed (offline): showing the saved copy. */
  failed: boolean;
  loadingMore: boolean;
  moreFailed: boolean;
  hasMore: boolean;
  refresh: () => Promise<void>;
  /** Refresh unless it was read a moment ago (and nothing was posted from here since). */
  refreshIfOld: () => void;
  loadMore: () => Promise<void>;
}

/**
 * A paged list of posts: the first page is saved on the phone (shown at once,
 * also offline) and refreshed on focus and on coming back to the app; later
 * pages load on scroll and stay, so going back from a post keeps the place. Taps and
 * comments still in the offline queue are applied on top, then whatever happened
 * here while the read was on its way (live.ts).
 */
function usePostList(userId: string | undefined, key: string | null, fetchPage: (before: string | null) => Promise<PostPage>, persist = true): PostList {
  const [pages, setPages] = useState<LoadedPosts | null>(null);
  const [listKey, setListKey] = useState(key);
  const posts = pages?.posts ?? null;
  const cursor = pages?.cursor ?? null;
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  // Reset before showing anything under a different account or re-enabled feed.
  if (listKey !== key) {
    setListKey(key);
    setPages(null);
    setLoading(true);
    setFailed(false);
    setMoreFailed(false);
    setLoadingMore(false);
  }
  const paging = useRef<number | null>(null);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  if (userId) setLiveOwner(userId);
  // What the saved first page holds, so taps made after it was read are saved too.
  const firstPage = useRef<PostPage | null>(null);
  // When the last read began (0 = none, or it failed).
  const readAt = useRef({ ms: 0, tick: 0 });

  useEffect(() => {
    if (!key || !persist) return;
    let alive = true;
    Promise.all([cacheGetStale<PostPage>(key), pendingPostChanges()]).then(([cached, pending]) => {
      if (!alive || !cached || firstPage.current) return;
      firstPage.current ??= cached;
      const saved = cached.data.map((p) => reconcileSaved(withPending(p, pending))).filter((p) => p !== null);
      setPages((prev) => prev ?? { posts: saved, cursor: cached.next_cursor });
    });
    return () => {
      alive = false;
    };
  }, [key, persist]);

  // A late answer must not replace a newer pull or populate a different feed.
  useEffect(() => () => {
    readAt.current = { ms: 0, tick: 0 };
    firstPage.current = null;
    paging.current = null;
  }, [key]);

  const refresh = useCallback(async () => {
    if (!key) return;
    const since = tick();
    readAt.current = { ms: Date.now(), tick: since };
    try {
      const [page, pending] = await Promise.all([fetchRef.current(null), pendingPostChanges()]);
      if (readAt.current.tick !== since) return;
      const fresh = latest(page.data, pending, since);
      setPages((prev) => refreshedPages(prev, { posts: fresh, cursor: page.next_cursor }));
      setFailed(false);
      if (persist) {
        firstPage.current = { data: fresh, next_cursor: page.next_cursor };
        cacheSet(key, firstPage.current, 0).catch(() => undefined);
      }
    } catch {
      if (readAt.current.tick !== since) return;
      readAt.current.ms = 0;
      setFailed(true);
    } finally {
      if (readAt.current.tick === since) setLoading(false);
    }
  }, [key, persist]);

  const loadMore = useCallback(async () => {
    if (!cursor || paging.current) return;
    const since = tick();
    paging.current = since;
    setMoreFailed(false);
    setLoadingMore(true);
    try {
      const [page, pending] = await Promise.all([fetchRef.current(cursor), pendingPostChanges()]);
      if (paging.current !== since) return;
      const more = latest(page.data, pending, since);
      setPages((prev) => {
        // A refresh started over meanwhile: this page no longer follows what's on screen.
        if (prev?.cursor !== cursor) return prev;
        const seen = new Set(prev.posts.map((p) => p.id));
        return { posts: [...prev.posts, ...more.filter((p) => !seen.has(p.id))], cursor: page.next_cursor };
      });
    } catch {
      if (paging.current === since) setMoreFailed(true);
    } finally {
      if (paging.current === since) {
        paging.current = null;
        setLoadingMore(false);
      }
    }
  }, [cursor]);

  const refreshIfOld = useCallback(() => {
    if (Date.now() - readAt.current.ms > FRESH_MS || postedSince(readAt.current.tick)) refresh();
  }, [refresh]);
  useFocusEffect(refreshIfOld);
  useReturnRefresh(refresh);
  useServerBack(refresh, failed);

  useEffect(() => onOfflineSync(() => {
    refresh();
  }), [refresh]);

  usePostEvents((e) => {
    setPages((prev) => {
      const next = prev ? applyEvent(prev.posts, e) : null;
      return prev && next && next !== prev.posts ? { ...prev, posts: next } : prev;
    });
    const first = firstPage.current;
    const data = first ? applyEvent(first.data, e) : null;
    if (!key || !first || !data || data === first.data) return;
    firstPage.current = { ...first, data };
    cacheSet(key, firstPage.current, 0).catch(() => undefined);
  });

  return { posts, loading, failed, loadingMore, moreFailed, hasMore: !!cursor, refresh, refreshIfOld, loadMore };
}

const latest = (list: Post[], pending: PendingPostChanges, since: number) =>
  list.map((p) => reconcile(withPending(p, pending), since)).filter((p) => p !== null);

/** The friends feed (GET /feed). */
export function useFeed(enabled = true): PostList {
  const { user } = useAuth();
  return usePostList(user?.id, enabled && user ? cacheKeys.feed(user.id) : null, (before) => getFeed(before));
}

/** Mounted by filter key. Use loaded matches immediately, asking the server only
 * when the combined list has older pages. Never persist a second offline copy. */
export function useFilteredFeed(all: PostList, filter: FeedFilter) {
  const { user } = useAuth();
  const key = user && all.hasMore ? `${cacheKeys.feed(user.id)}:${filter}` : null;
  const matches = useCallback((p: Post) => filter === 'prs' ? p.pr_count > 0 : p.kind === filter, [filter]);
  const filtered = usePostList(user?.id, key, async (before) => {
    const page = await getFeed(before, undefined, filter);
    // Older servers ignore the filter. Never show unrelated posts.
    return { ...page, data: page.data.filter(matches) };
  }, false);
  const local = useMemo(() => all.posts?.filter(matches) ?? null, [all.posts, matches]);
  const [retrying, setRetrying] = useState(false);
  const { refresh, failed } = filtered;
  // Also called by the end of a short list while the first read is still running.
  const retry = useCallback(async () => {
    if (!failed) return;
    setRetrying(true);
    await refresh();
    setRetrying(false);
  }, [failed, refresh]);
  if (!key) return { ...all, posts: local };
  if (filtered.posts || !local?.length) return filtered;
  // Until the server answers there may be older matches: never "that's everything".
  return { ...filtered, posts: local, failed: false, hasMore: true, loadingMore: filtered.loading || retrying, moreFailed: filtered.failed, loadMore: retry };
}

/** One person's posts (your own when authorId is the signed-in user). */
export function useUserPosts(authorId: string | null): PostList {
  const { user } = useAuth();
  return usePostList(user?.id, user && authorId ? cacheKeys.userPosts(user.id, authorId) : null, (before) => getUserPosts(authorId ?? undefined, before));
}

/** When the user last looked at the feed (newest post seen); mark() moves it on. */
export function useFeedSeen() {
  const { user } = useAuth();
  const key = user ? cacheKeys.feedSeen(user.id) : null;
  const [seenAt, setSeenAt] = useState<string | null | undefined>(undefined);
  const seenRef = useRef(seenAt);
  seenRef.current = seenAt;
  useFocusEffect(useCallback(() => {
    if (!key) return;
    cacheGetStale<string>(key).then((v) => setSeenAt(v ?? null));
  }, [key]));
  const mark = useCallback((posts: Post[]) => {
    const at = newestAt(posts);
    if (!key || !at) return;
    // Only ever forward: deleting the newest post must not make older ones "new" again.
    if (seenRef.current && seenRef.current >= at) return;
    setSeenAt(at);
    cacheSet(key, at, 0).catch(() => undefined);
  }, [key]);
  return { seenAt, mark };
}

/** Home's one read of the feed: the list, and how many friends' posts are new since the last look. */
export function useHomeFeed() {
  const on = useSocialFeed();
  const list = useFeed(on);
  const { seenAt, mark } = useFeedSeen();
  const unseen = on && list.posts && seenAt !== undefined ? unseenCount(list.posts, seenAt) : 0;
  return { on, list, seenAt, mark, unseen };
}
export type HomeFeed = ReturnType<typeof useHomeFeed>;

/** A post as the saved feed has it (read more often), else as last opened here: so it opens offline too. */
async function savedPost(userId: string, id: string): Promise<Post | null> {
  const feed = await cacheGetStale<PostPage>(cacheKeys.feed(userId));
  return feed?.data.find((p) => p.id === id) ?? cacheGetStale<Post>(cacheKeys.post(userId, id));
}

/**
 * One post: exactly as the list it was opened from shows it, then the server's.
 * notFound once the server says it's gone or hidden (not when it's deleted here:
 * the page closes itself, and flashed "isn't available" on the way out).
 */
export function usePost(id: string) {
  const { user } = useAuth();
  const key = user && id ? cacheKeys.post(user.id, id) : null;
  if (user) setLiveOwner(user.id);
  const [post, setPost] = useState<Post | null>(() => knownPost(id));
  const [notFound, setNotFound] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!key || !user) return;
    let alive = true;
    Promise.all([savedPost(user.id, id), pendingPostChanges()]).then(([cached, pending]) => {
      if (alive && cached) setPost((prev) => prev ?? reconcileSaved(withPending(cached, pending)));
    });
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(async () => {
    if (!key) return;
    const since = tick();
    try {
      const [read, pending] = await Promise.all([getPost(id), pendingPostChanges()]);
      const fresh = reconcile(withPending(read, pending), since);
      if (!fresh) return;
      setPost(fresh);
      setNotFound(false);
      setFailed(false);
      cacheSet(key, fresh, 0).catch(() => undefined);
    } catch (e) {
      if ((e as { status?: number }).status === 404) setNotFound(true);
      else setFailed(true);
    }
  }, [id, key]);

  useFocusEffect(useCallback(() => {
    refresh();
  }, [refresh]));

  useServerBack(refresh, failed);

  usePostEvents((e) => {
    if (e.id === id && e.patch) setPost((prev) => (prev ? { ...prev, ...e.patch } : prev));
  });

  return { post, notFound, failed, refresh };
}

/** A post's comments, oldest first, with the ones still queued on this phone at the end. */
export function useComments(postId: string, me: PostAuthor | null) {
  const { user } = useAuth();
  const key = user && postId ? cacheKeys.postComments(user.id, postId) : null;
  // The card already showed them all: no gap while they load.
  const [comments, setComments] = useState<PostComment[] | null>(() => {
    const p = knownPost(postId);
    return p && p.comment_count === p.preview_comments.length ? p.preview_comments : null;
  });
  const [failed, setFailed] = useState(false);

  const withQueued = useCallback((list: PostComment[], pending: PendingPostChanges) => {
    const kept = list.filter((c) => !pending.deletedComments.has(c.id));
    const queued = me ? (pending.comments.get(postId) ?? []).map((c) => pendingComment(postId, me, c, new Date().toISOString())) : [];
    const ids = new Set(kept.map((c) => c.id));
    return [...kept, ...queued.filter((c) => !ids.has(c.id))];
  }, [me, postId]);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    Promise.all([cacheGetStale<PostComment[]>(key), pendingPostChanges()]).then(([cached, pending]) => {
      if (alive && cached) setComments((prev) => prev ?? withQueued(cached, pending));
    });
    return () => {
      alive = false;
    };
  }, [key, withQueued]);

  const refresh = useCallback(async () => {
    if (!key) return;
    const since = tick();
    try {
      // Comments come oldest first, 50 a page: a long thread loads every page.
      let all: PostComment[] = [];
      let after: string | null = null;
      for (let i = 0; i < 10; i++) {
        const page = await getComments(postId, after);
        all = all.concat(page.data);
        after = page.next_cursor;
        if (!after) break;
      }
      setComments(reconcileComments(postId, withQueued(all, await pendingPostChanges()), since));
      setFailed(false);
      cacheSet(key, all, 0).catch(() => undefined);
    } catch {
      setFailed(true);
    }
  }, [key, postId, withQueued]);

  useFocusEffect(useCallback(() => {
    refresh();
  }, [refresh]));

  useEffect(() => onOfflineSync(() => {
    refresh();
  }), [refresh]);

  useServerBack(refresh, failed);

  return { comments, setComments, failed, refresh };
}

/** Which post a Roam / workout became, if it was posted from this phone (or once the server said so). */
export function usePostForSource(sourceId: string | null) {
  const { user } = useAuth();
  const key = user && sourceId ? cacheKeys.postForSource(user.id, sourceId) : null;
  const [postId, setPostIdState] = useState<string | null>(null);
  const [queued, setQueued] = useState(false);
  const recheck = useCallback(() => {
    if (!key || !sourceId) return;
    cacheGetStale<string>(key).then((v) => setPostIdState(v ?? null));
    pendingPostChanges().then((p) => setQueued(p.posts.has(sourceId)));
  }, [key, sourceId]);
  useFocusEffect(recheck);
  // A queued post sent while this screen stays open: show it as posted.
  useEffect(() => onOfflineSync(recheck), [recheck]);
  const setPostId = useCallback((id: string | null) => {
    setPostIdState(id);
    if (key && id) cacheSet(key, id, 0).catch(() => undefined);
  }, [key]);
  return { postId, setPostId, queued, setQueued };
}

/** Muted user ids (GET /friends/mutes), saved for offline. */
export function useMutes(enabled = true) {
  const { user } = useAuth();
  const key = enabled && user ? cacheKeys.mutes(user.id) : null;
  const [ids, setIds] = useState<string[] | null>(null);
  const refresh = useCallback(async () => {
    if (!key) return;
    cacheGetStale<string[]>(key).then((v) => setIds((prev) => prev ?? v ?? null));
    try {
      const fresh = await getMutes();
      setIds(fresh);
      cacheSet(key, fresh, 0).catch(() => undefined);
    } catch {
      // Keep the saved copy.
    }
  }, [key]);
  useFocusEffect(useCallback(() => {
    refresh();
  }, [refresh]));
  const set = useCallback((id: string, muted: boolean) => {
    setIds((prev) => {
      const next = muted ? [...new Set([...(prev ?? []), id])] : (prev ?? []).filter((x) => x !== id);
      if (key) cacheSet(key, next, 0).catch(() => undefined);
      return next;
    });
  }, [key]);
  return { ids, set };
}
