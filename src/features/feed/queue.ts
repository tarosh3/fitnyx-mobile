import { isAuthError } from '@/src/lib/api';
import {
  addComment, createPost, deleteComment, setPostProps,
  type CreatePostInput, type Post, type PostComment,
} from '@/src/lib/api/posts';
import { addToOfflineQueue, getOfflineQueue, updateOfflineQueue, type OfflineMutation } from '@/src/lib/cache/indexeddb';
import { isOfflineId, resolveId } from '@/src/lib/offline/offlineStore';
import { markPosted } from './live';

// Posts, props and comments made offline (or on a transient error) wait in the
// offline queue; every one is idempotent server-side (client ids, PUT/DELETE
// props), so a replay is harmless. Sent by syncEngine (sendQueuedPostChange).

export const CREATE_POST = 'CREATE_POST';
export const SET_PROPS = 'SET_PROPS';
export const ADD_COMMENT = 'ADD_COMMENT';
export const DELETE_COMMENT = 'DELETE_COMMENT';

export interface QueuedPost extends CreatePostInput {
  /** Who posted (for the post-for-source cache key once it syncs). */
  user_id: string;
}

/** A Roam still uploading or a workout started offline: the server doesn't know it yet. */
export function isLocalSourceId(id: string): boolean {
  return isOfflineId(id) || id.startsWith('pending-');
}

function isTransient(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * The server refused for going too fast (too many posts / comments, or the same
 * comment again). Say so now: a queued copy would quietly send it later anyway.
 */
function isRateLimited(error: unknown): boolean {
  return (error as { status?: number }).status === 429;
}

/** No HTTP status (never reached the server) or a retryable one. */
export function shouldQueue(error: unknown): boolean {
  if (isAuthError(error)) return false;
  const status = (error as { status?: number }).status;
  return status === undefined || isTransient(status);
}

/** Is the Roam / workout a queued post points at still waiting in the queue itself? */
export async function sourceStillQueued(localId: string, serverId: string): Promise<boolean> {
  const queue = await getOfflineQueue().catch(() => []);
  for (const m of queue) {
    if (m.type === 'SAVE_ACTIVITY' && `pending-${m.payload?.client_activity_id}` === localId) return true;
    const session = m.payload?.sessionId;
    if (typeof session === 'string' && (session === localId || (await resolveId(session)) === serverId)) return true;
  }
  return false;
}

export type PublishResult =
  | { status: 'posted'; post: Post }
  | { status: 'exists'; post: Post }
  | { status: 'queued' };

/** Posts a Roam or workout, or queues it. A source posted already returns that post. */
export async function publishPost(input: QueuedPost): Promise<PublishResult> {
  const { user_id: _, ...body } = input;
  if (!isLocalSourceId(input.source_id)) {
    try {
      const post = await createPost(body);
      markPosted();
      return { status: 'posted', post };
    } catch (error) {
      const e = error as { status?: number; code?: string; data?: { post?: Post } };
      if (e.status === 409 && e.code === 'ALREADY_POSTED' && e.data?.post) return { status: 'exists', post: e.data.post };
      // A workout whose finish is still queued isn't postable yet: wait behind it.
      const waiting = e.code === 'SOURCE_NOT_FOUND' && (await sourceStillQueued(input.source_id, input.source_id));
      if (!waiting && (isRateLimited(error) || !shouldQueue(error))) throw error;
    }
  }
  await addToOfflineQueue({ type: CREATE_POST, payload: input });
  return { status: 'queued' };
}

/** Gives or takes back props. The newest tap wins: an older queued one is dropped. */
export async function sendProps(postId: string, on: boolean): Promise<{ queued: boolean; count: number | null }> {
  await updateOfflineQueue((queue) => queue.filter((m) => !(m.type === SET_PROPS && m.payload?.postId === postId)));
  try {
    const res = await setPostProps(postId, on);
    return { queued: false, count: res?.props_count ?? null };
  } catch (error) {
    if (!shouldQueue(error)) throw error;
    await addToOfflineQueue({ type: SET_PROPS, payload: { postId, on } });
    return { queued: true, count: null };
  }
}

/** Sends a comment, or queues it (returns null). */
export async function sendComment(postId: string, clientCommentId: string, body: string): Promise<PostComment | null> {
  try {
    return await addComment(postId, clientCommentId, body);
  } catch (error) {
    if (isRateLimited(error) || !shouldQueue(error)) throw error;
    await addToOfflineQueue({ type: ADD_COMMENT, payload: { postId, clientCommentId, body } });
    return null;
  }
}

/** Removes a comment: a still-queued one never leaves the phone; else delete (or queue the delete). */
export async function removeComment(postId: string, commentId: string): Promise<void> {
  let dropped = false;
  await updateOfflineQueue((queue) => {
    const next = queue.filter((m) => !(m.type === ADD_COMMENT && m.payload?.clientCommentId === commentId));
    dropped = next.length !== queue.length;
    return next;
  });
  if (dropped) return;
  try {
    await deleteComment(postId, commentId);
  } catch (error) {
    if ((error as { status?: number }).status === 404) return;
    if (!shouldQueue(error)) throw error;
    await addToOfflineQueue({ type: DELETE_COMMENT, payload: { postId, commentId } });
  }
}

export interface PendingPostChanges {
  /** Props taps not sent yet: post id → given. */
  props: Map<string, boolean>;
  /** Comments not sent yet, by post. */
  comments: Map<string, { clientCommentId: string; body: string }[]>;
  deletedComments: Set<string>;
  /** Posts not sent yet, by source id. */
  posts: Map<string, QueuedPost>;
}

export function pendingFrom(queue: OfflineMutation[]): PendingPostChanges {
  const out: PendingPostChanges = { props: new Map(), comments: new Map(), deletedComments: new Set(), posts: new Map() };
  for (const m of queue) {
    const p = m.payload ?? {};
    if (m.type === SET_PROPS) out.props.set(p.postId, !!p.on);
    if (m.type === ADD_COMMENT) out.comments.set(p.postId, [...(out.comments.get(p.postId) ?? []), { clientCommentId: p.clientCommentId, body: p.body }]);
    if (m.type === DELETE_COMMENT) out.deletedComments.add(p.commentId);
    if (m.type === CREATE_POST) out.posts.set(p.source_id, p as QueuedPost);
  }
  return out;
}

export async function pendingPostChanges(): Promise<PendingPostChanges> {
  return pendingFrom(await getOfflineQueue().catch(() => []));
}
