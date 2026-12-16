import { useCallback, useEffect, useRef, useState } from 'react';

import { uuidV4 } from '@/src/features/roam/recordingStore';
import { useToast } from '@/src/features/workouts/ui/Toast';
import { haptic } from '@/src/lib/haptics';
import { reportContent, type Post, type PostAuthor, type PostComment } from '@/src/lib/api/posts';
import { commentDeleted, commentFailed, commentQueued, commentSending, commentSent } from './live';
import { postErrorMessage } from './model';
import { pendingPostChanges, removeComment, sendComment } from './queue';

type SetComments = React.Dispatch<React.SetStateAction<PostComment[] | null>>;

/**
 * Writing and removing comments on one post. A comment shows at once, here and
 * on the post's card; offline it waits in the queue (marked with a clock) and
 * is sent on reconnect. Several go out one after another, in the order written.
 */
export function useCommentActions(post: Post | null, me: PostAuthor | null, setComments: SetComments) {
  const toast = useToast();
  const [queued, setQueued] = useState<ReadonlySet<string>>(new Set());
  /** Still on their way to the server, by id. */
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const onTheWay = useRef<Set<string>>(new Set()); // their texts
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const postId = post?.id ?? '';

  useEffect(() => {
    if (!postId) return;
    pendingPostChanges().then((p) => setQueued(new Set((p.comments.get(postId) ?? []).map((c) => c.clientCommentId))));
  }, [postId]);

  /** Resolves false when it wasn't sent: the caller gives the text back. */
  const send = useCallback(async (text: string): Promise<boolean> => {
    const body = text.trim();
    // The same words twice in a row is a double tap.
    if (!postId || !me || !body || onTheWay.current.has(body)) return false;
    const draft: PostComment = { id: uuidV4(), post_id: postId, author: me, body, created_at: new Date().toISOString() };
    haptic.light();
    onTheWay.current.add(body);
    setSending((prev) => new Set(prev).add(draft.id));
    setComments((prev) => [...(prev ?? []), draft]);
    commentSending(draft);
    const turn = line.current.then(() => sendComment(postId, draft.id, body));
    line.current = turn.catch(() => undefined);
    try {
      const saved = await turn;
      if (saved) {
        commentSent(draft, saved);
        // A refresh meanwhile may have put the saved one in the draft's place already.
        setComments((prev) => (prev ?? []).map((c) => (c.id === draft.id ? saved : c)).filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i));
      } else {
        commentQueued(draft);
        setQueued((prev) => new Set(prev).add(draft.id));
      }
      return true;
    } catch (e) {
      commentFailed(draft);
      setComments((prev) => (prev ?? []).filter((c) => c.id !== draft.id));
      toast(postErrorMessage(e), 'error');
      return false;
    } finally {
      onTheWay.current.delete(body);
      setSending((prev) => new Set([...prev].filter((id) => id !== draft.id)));
    }
  }, [me, postId, setComments, toast]);

  const remove = useCallback(async (comment: PostComment): Promise<boolean> => {
    if (!postId) return false;
    try {
      await removeComment(postId, comment.id);
      commentDeleted(comment);
      setComments((prev) => (prev ?? []).filter((c) => c.id !== comment.id));
      return true;
    } catch (e) {
      toast(postErrorMessage(e), 'error');
      return false;
    }
  }, [postId, setComments, toast]);

  const report = useCallback(async (comment: PostComment): Promise<boolean> => {
    try {
      await reportContent({ comment_id: comment.id, reason: 'abuse' });
      return true;
    } catch (e) {
      toast(postErrorMessage(e), 'error');
      return false;
    }
  }, [toast]);

  return { send, remove, report, sending, queued };
}
