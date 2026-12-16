import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getComments, getFeed, getMutes, getPost, getUserPosts, type Post, type PostAuthor, type PostComment, type PostPage } from '@/src/lib/api/posts';
import { useReturnRefresh } from '@/src/hooks/useReturnRefresh';
import { cacheGetStale, cacheKeys, cacheSet } from '@/src/lib/cache';
import { onOfflineSync } from '@/src/lib/offline/syncEngine';
import { useAuth } from '@/src/providers/AuthProvider';
import { useSocialFeed } from './flag';
import { newestAt, pendingComment, refreshedPages, unseenCount, withPending, type LoadedPosts } from './model';
import { pendingPostChanges, type PendingPostChanges } from './queue';

// One post can be on screen twice (feed + its page): a change made on one
// reaches the other through these events instead of a refetch.
type PostEvent = { id: string; patch?: Partial<Post>; removed?: boolean; hideAuthor?: string };
const listeners = new Set<(e: PostEvent) => void>();

export function emitPostChange(e: PostEvent) {
  listeners.forEach((l) => l(e));
}

function usePostEvents(onEvent: (e: PostEvent) => void) {
  const ref = useRef(onEvent);
  ref.current = onEvent;
  useEffect(() => {
    const l = (e: PostEvent) => ref.current(e);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}

function applyEvent(posts: Post[], e: PostEvent): Post[] {
  if (e.hideAuthor) return posts.filter((p) => p.author.id !== e.hideAuthor);
  if (e.removed) return posts.filter((p) => p.id !== e.id);
  if (!e.patch) return posts;
  return posts.map((p) => (p.id === e.id ? { ...p, ...e.patch } : p));
}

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
  hasMore: boolean;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
}

/**
 * A paged list of posts: the first page is saved on the phone (shown at once,
 * also offline) and refreshed on focus and on coming back to the app; later
 * pages load on scroll and stay, so going back from a post keeps the place. Taps and
 * comments still in the offline queue are applied on top.
 */
function usePostList(key: string | null, fetchPage: (before: string | null) => Promise<PostPage>): PostList {
  const [pages, setPages] = useState<LoadedPosts | null>(null);
  const posts = pages?.posts ?? null;
  const cursor = pages?.cursor ?? null;
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const merge = (list: Post[], pending: PendingPostChanges) => list.map((p) => withPending(p, pending));

  useEffect(() => {
    if (!key) return;
    let alive = true;
    Promise.all([cacheGetStale<PostPage>(key), pendingPostChanges()]).then(([cached, pending]) => {
      if (alive && cached) {
        setPages((prev) => prev ?? { posts: merge(cached.data, pending), cursor: cached.next_cursor });
      }
    });
    return () => {
      alive = false;
    };
  }, [key]);

  const refresh = useCallback(async () => {
    if (!key) return;
    try {
      const [page, pending] = await Promise.all([fetchRef.current(null), pendingPostChanges()]);
      setPages((prev) => refreshedPages(prev, { posts: merge(page.data, pending), cursor: page.next_cursor }));
      setFailed(false);
      cacheSet(key, page, 0).catch(() => undefined);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [key]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const [page, pending] = await Promise.all([fetchRef.current(cursor), pendingPostChanges()]);
      setPages((prev) => {
        // A refresh started over meanwhile: this page no longer follows what's on screen.
        if (prev?.cursor !== cursor) return prev;
        const seen = new Set(prev.posts.map((p) => p.id));
        return { posts: [...prev.posts, ...merge(page.data, pending).filter((p) => !seen.has(p.id))], cursor: page.next_cursor };
      });
    } catch {
      // Offline: stop here; pull to refresh tries again.
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore]);

  useFocusEffect(useCallback(() => {
    refresh();
  }, [refresh]));
  useReturnRefresh(refresh);

  useEffect(() => onOfflineSync(() => {
    refresh();
  }), [refresh]);

  usePostEvents((e) => setPages((prev) => (prev ? { ...prev, posts: applyEvent(prev.posts, e) } : prev)));

  return { posts, loading, failed, loadingMore, hasMore: !!cursor, refresh, loadMore };
}

/** The friends feed (GET /feed). */
export function useFeed(enabled = true): PostList {
  const { user } = useAuth();
  return usePostList(enabled && user ? cacheKeys.feed(user.id) : null, (before) => getFeed(before));
}

/** One person's posts (your own when authorId is the signed-in user). */
export function useUserPosts(authorId: string | null): PostList {
  const { user } = useAuth();
  return usePostList(user && authorId ? cacheKeys.userPosts(user.id, authorId) : null, (before) => getUserPosts(authorId ?? undefined, before));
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

/** A post as last opened here, else as it was in the saved feed (so it opens offline the first time too). */
async function savedPost(userId: string, id: string): Promise<Post | null> {
  const opened = await cacheGetStale<Post>(cacheKeys.post(userId, id));
  if (opened) return opened;
  const feed = await cacheGetStale<PostPage>(cacheKeys.feed(userId));
  return feed?.data.find((p) => p.id === id) ?? null;
}

/** One post: saved copy at once, then the server's. notFound once the server says it's gone or hidden. */
export function usePost(id: string) {
  const { user } = useAuth();
  const key = user && id ? cacheKeys.post(user.id, id) : null;
  const [post, setPost] = useState<Post | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!key || !user) return;
    let alive = true;
    Promise.all([savedPost(user.id, id), pendingPostChanges()]).then(([cached, pending]) => {
      if (alive && cached) setPost((prev) => prev ?? withPending(cached, pending));
    });
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(async () => {
    if (!key) return;
    try {
      const [fresh, pending] = await Promise.all([getPost(id), pendingPostChanges()]);
      setPost(withPending(fresh, pending));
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

  usePostEvents((e) => {
    if (e.id !== id) return;
    if (e.removed) setNotFound(true);
    else if (e.patch) setPost((prev) => (prev ? { ...prev, ...e.patch } : prev));
  });

  return { post, setPost, notFound, failed, refresh };
}

/** A post's comments, oldest first, with the ones still queued on this phone at the end. */
export function useComments(postId: string, me: PostAuthor | null) {
  const { user } = useAuth();
  const key = user && postId ? cacheKeys.postComments(user.id, postId) : null;
  const [comments, setComments] = useState<PostComment[] | null>(null);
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
      setComments(withQueued(all, await pendingPostChanges()));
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
