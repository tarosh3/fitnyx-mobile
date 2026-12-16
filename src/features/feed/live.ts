import { replaceEqualDeep } from '@tanstack/react-query';
import type { Post, PostAuthor, PostComment, UpdatePostInput } from '@/src/lib/api/posts';
import { cacheKeys, cacheSet } from '@/src/lib/cache';

// What this phone knows about posts right now. The same post shows in the feed,
// on its own page and in a person's list, and an answer that left the server
// before a tap must never undo that tap. So: every post from the server goes
// through `reconcile`, every change through `patchPost`, and all screens hear it.

export type PostEvent = { id: string; patch?: Partial<Post>; removed?: boolean; hideAuthor?: string };
const listeners = new Set<(e: PostEvent) => void>();
export function onPostEvent(l: (e: PostEvent) => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
const tell = (e: PostEvent) => listeners.forEach((l) => l(e));

/** Order of events on this phone: a read that began before a change settled may not include it. */
let clock = 0;
export const tick = () => ++clock;
/** For a copy saved on the phone: older than anything that happened since the app opened. */
export const SAVED_COPY = -1;

type Settled = number | null; // null = still being sent
interface PropsTap { on: boolean; settled: Settled }
interface Sent { comment: PostComment; settled: Settled }

const posts = new Map<string, Post>();
const taps = new Map<string, PropsTap>();
const sent = new Map<string, Map<string, Sent>>();
const deletedComments = new Map<string, { postId: string; settled: number }>();
const edits = new Map<string, { patch: Partial<Post>; settled: number }>();
const gone = new Map<string, number>();
const hiddenAuthors = new Map<string, number>();
/** Server comment id → the id it was written with, so its row stays the same row once it's sent. */
const writtenAs = new Map<string, string>();
let owner: string | null = null;

/** Another account signed in: nothing here is about them. */
export function setLiveOwner(userId: string) {
  if (owner === userId) return;
  owner = userId;
  [posts, taps, sent, deletedComments, edits, gone, hiddenAuthors, writtenAs].forEach((m) => m.clear());
}

export const knownPost = (id: string): Post | null => posts.get(id) ?? null;
export const commentKey = (c: PostComment) => writtenAs.get(c.id) ?? c.id;

const missedBy = (since: number, settled: Settled) => settled === null || settled > since;
const same = (a: PostComment, b: PostComment) => a.id === b.id || (a.author.id === b.author.id && a.body === b.body);
/** The newest two, oldest first (the server's PreviewComments). */
const preview = (list: PostComment[]) => list.slice(-2);

/**
 * A post read from the server (`since` = tick() when the read began), with what
 * happened here meanwhile. null = deleted, reported or muted here.
 */
export function reconcile(post: Post, since: number): Post | null {
  const id = post.id;
  if (missedBy(since, gone.get(id) ?? -2) || missedBy(since, hiddenAuthors.get(post.author.id) ?? -2)) return null;
  let next = post;
  const edit = edits.get(id);
  if (edit && missedBy(since, edit.settled)) next = { ...next, ...edit.patch };
  const tap = taps.get(id);
  if (tap && missedBy(since, tap.settled)) next = withProps(next, tap.on);
  for (const [cid, d] of deletedComments) {
    if (d.postId !== id || !missedBy(since, d.settled)) continue;
    next = { ...next, comment_count: Math.max(0, next.comment_count - 1), preview_comments: next.preview_comments.filter((c) => c.id !== cid) };
  }
  for (const s of sent.get(id)?.values() ?? []) {
    if (!missedBy(since, s.settled) || next.preview_comments.some((c) => same(c, s.comment))) continue;
    next = { ...next, comment_count: next.comment_count + 1, preview_comments: preview([...next.preview_comments, s.comment]) };
  }
  // Reuse untouched cards (and their route/lift data) across background reads.
  const previous = posts.get(id);
  if (previous) next = replaceEqualDeep(previous, next);
  posts.set(id, next);
  return next;
}

/** A saved copy never replaces what this phone already knows. */
export function reconcileSaved(post: Post): Post | null {
  if (gone.has(post.id) || hiddenAuthors.has(post.author.id)) return null;
  return posts.get(post.id) ?? reconcile(post, SAVED_COPY);
}

/** The comments read from the server, plus the ones it hadn't got yet, minus the ones deleted here. */
export function reconcileComments(postId: string, list: PostComment[], since: number): PostComment[] {
  const kept = list.filter((c) => {
    const d = deletedComments.get(c.id);
    return !(d && missedBy(since, d.settled));
  });
  const missing = [...(sent.get(postId)?.values() ?? [])].filter((s) => missedBy(since, s.settled) && !kept.some((c) => same(c, s.comment)));
  return missing.length ? [...kept, ...missing.map((s) => s.comment)] : kept;
}

/** Changes a post everywhere it shows, and in the copy saved for offline. */
export function patchPost(id: string, patch: Partial<Post>) {
  const cur = posts.get(id);
  if (cur) {
    const next = { ...cur, ...patch };
    posts.set(id, next);
    if (owner) cacheSet(cacheKeys.post(owner, id), next, 0).catch(() => undefined);
  }
  tell({ id, patch });
}

function withProps<T extends Pick<Post, 'gave_props' | 'props_count'>>(p: T, on: boolean): T {
  return p.gave_props === on ? p : { ...p, gave_props: on, props_count: Math.max(0, p.props_count + (on ? 1 : -1)) };
}

/** Shows props given or taken back at once. False when it already shows that. */
export function tapProps(post: Post, on: boolean): boolean {
  const cur = posts.get(post.id) ?? post;
  if (cur.gave_props === on) return false;
  posts.set(post.id, cur);
  taps.set(post.id, { on, settled: null });
  const next = withProps(cur, on);
  patchPost(post.id, { gave_props: next.gave_props, props_count: next.props_count });
  return true;
}

export const wantedProps = (id: string) => taps.get(id)?.on;

/** The server (or the offline queue) has the last tap. `count` = its own count, when it said. */
export function settleProps(id: string, on: boolean, count: number | null) {
  taps.set(id, { on, settled: tick() });
  if (count != null && posts.get(id)?.props_count !== count) patchPost(id, { props_count: count });
}

/** The server refused: show what it has. */
export function undoProps(id: string, server: boolean) {
  const cur = posts.get(id);
  taps.delete(id);
  if (cur) {
    const back = withProps(cur, server);
    patchPost(id, { gave_props: back.gave_props, props_count: back.props_count });
  }
}

/** A comment written here shows at once, on the post and on its card. */
export function commentSending(c: PostComment) {
  const mine = sent.get(c.post_id) ?? new Map<string, Sent>();
  mine.set(c.id, { comment: c, settled: null });
  sent.set(c.post_id, mine);
  const p = posts.get(c.post_id);
  if (p) patchPost(p.id, { comment_count: p.comment_count + 1, preview_comments: preview([...p.preview_comments, c]) });
}

export function commentSent(draft: PostComment, saved: PostComment) {
  writtenAs.set(saved.id, draft.id);
  sent.get(draft.post_id)?.set(draft.id, { comment: saved, settled: tick() });
  const p = posts.get(draft.post_id);
  if (p) patchPost(p.id, { preview_comments: p.preview_comments.map((c) => (c.id === draft.id ? saved : c)) });
}

/** In the offline queue now, which puts it on top of every read itself (withPending). */
export function commentQueued(draft: PostComment) {
  sent.get(draft.post_id)?.delete(draft.id);
}

export function commentFailed(draft: PostComment) {
  sent.get(draft.post_id)?.delete(draft.id);
  takeOff(draft.post_id, draft.id);
}

export function commentDeleted(c: PostComment) {
  sent.get(c.post_id)?.delete(commentKey(c));
  deletedComments.set(c.id, { postId: c.post_id, settled: tick() });
  takeOff(c.post_id, c.id);
}

function takeOff(postId: string, commentId: string) {
  const p = posts.get(postId);
  if (p) patchPost(postId, { comment_count: Math.max(0, p.comment_count - 1), preview_comments: p.preview_comments.filter((c) => c.id !== commentId) });
}

/** An edit the server saved. Only what an edit can change: its counts may be older than a tap. */
export function postEdited(next: Post, input: UpdatePostInput) {
  const patch: Partial<Post> = { title: next.title, caption: next.caption, visibility: next.visibility, show_map: next.show_map };
  if (input.show_map !== undefined) patch.roam = next.roam;
  edits.set(next.id, { patch, settled: tick() });
  patchPost(next.id, patch);
}

/** Deleted or reported here: it leaves every list, and a read already on its way can't bring it back. */
export function postGone(id: string) {
  gone.set(id, tick());
  posts.delete(id);
  tell({ id, removed: true });
}

export function authorHidden(authorId: string) {
  hiddenAuthors.set(authorId, tick());
  tell({ id: '', hideAuthor: authorId });
}

/** You, then the newest others: the faces under a post. The server leaves you out of `props_from`. */
export function propsFaces(post: Post, me: PostAuthor | null, max = 3): PostAuthor[] {
  const others = (post.props_from ?? []).filter((a) => a.id !== me?.id);
  return (post.gave_props && me ? [me, ...others] : others).slice(0, max);
}

// A list read a moment ago needn't be read again just for coming back to it;
// something posted from this phone makes every list old at once.
let postedAt = 0;
export const markPosted = () => {
  postedAt = tick();
};
export const postedSince = (since: number) => postedAt > since;
