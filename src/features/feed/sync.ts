import { addComment, createPost, deleteComment, setPostProps, type Post } from '@/src/lib/api/posts';
import { cacheKeys, cacheSet } from '@/src/lib/cache';
import type { OfflineMutation } from '@/src/lib/cache/indexeddb';
import { resolveId } from '@/src/lib/offline/offlineStore';
import { ADD_COMMENT, CREATE_POST, DELETE_COMMENT, isLocalSourceId, SET_PROPS, sourceStillQueued, type QueuedPost } from './queue';

export const POST_MUTATIONS = new Set([CREATE_POST, SET_PROPS, ADD_COMMENT, DELETE_COMMENT]);

// The sync engine keeps a mutation whose error says "not yet synced".
const notYetSynced = () => new Error('Source not yet synced');

async function sendPost(p: QueuedPost): Promise<void> {
  const { user_id: userId, ...body } = p;
  const source = await resolveId(p.source_id);
  if (isLocalSourceId(source)) throw notYetSynced();
  let post: Post;
  try {
    post = await createPost({ ...body, source_id: source });
  } catch (error) {
    const e = error as { status?: number; code?: string; data?: { post?: Post } };
    if (e.status === 409 && e.code === 'ALREADY_POSTED' && e.data?.post) post = e.data.post;
    // A workout whose finish (or a Roam whose upload) is still queued isn't a postable source yet.
    else if (e.code === 'SOURCE_NOT_FOUND' && (await sourceStillQueued(p.source_id, source))) throw notYetSynced();
    else throw error;
  }
  await cacheSet(cacheKeys.postForSource(userId, p.source_id), post.id, 0).catch(() => undefined);
  if (source !== p.source_id) await cacheSet(cacheKeys.postForSource(userId, source), post.id, 0).catch(() => undefined);
}

/** Sends one queued post change (POST_MUTATIONS). A post that's gone (404) needs nothing more. */
export async function sendQueuedPostChange(m: OfflineMutation): Promise<void> {
  const p = m.payload ?? {};
  try {
    switch (m.type) {
      case CREATE_POST: return await sendPost(p as QueuedPost);
      case SET_PROPS: await setPostProps(p.postId, !!p.on); return;
      case ADD_COMMENT: await addComment(p.postId, p.clientCommentId, p.body); return;
      case DELETE_COMMENT: await deleteComment(p.postId, p.commentId); return;
    }
  } catch (error) {
    const e = error as { status?: number; code?: string };
    if (m.type !== CREATE_POST && e.status === 404) return;
    // The same text was already posted under another id: drop it, or it would go through once the window passes.
    if (e.code === 'COMMENT_REPEAT') return;
    throw error;
  }
}
