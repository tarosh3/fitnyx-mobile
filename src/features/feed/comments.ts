import { useCallback, useEffect, useState } from 'react';

import { uuidV4 } from '@/src/features/roam/recordingStore';
import { useToast } from '@/src/features/workouts/ui/Toast';
import { reportContent, type Post, type PostAuthor, type PostComment } from '@/src/lib/api/posts';
import { emitPostChange } from './data';
import { postErrorMessage } from './model';
import { pendingPostChanges, removeComment, sendComment } from './queue';

/**
 * Writing and removing comments on one post. A comment shows at once; offline
 * it waits in the queue (marked with a clock) and is sent on reconnect.
 */
export function useCommentActions(post: Post | null, me: PostAuthor | null, setComments: React.Dispatch<React.SetStateAction<PostComment[] | null>>) {
  const toast = useToast();
  const [queued, setQueued] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const postId = post?.id ?? '';

  useEffect(() => {
    if (!postId) return;
    pendingPostChanges().then((p) => setQueued(new Set((p.comments.get(postId) ?? []).map((c) => c.clientCommentId))));
  }, [postId]);

  const bump = useCallback((by: number) => {
    if (post) emitPostChange({ id: post.id, patch: { comment_count: Math.max(0, post.comment_count + by) } });
  }, [post]);

  const send = useCallback(async (text: string): Promise<boolean> => {
    const body = text.trim();
    if (!post || !me || !body || sending) return false;
    const id = uuidV4();
    const draft: PostComment = { id, post_id: post.id, author: me, body, created_at: new Date().toISOString() };
    setSending(true);
    setComments((prev) => [...(prev ?? []), draft]);
    try {
      const saved = await sendComment(post.id, id, body);
      if (saved) setComments((prev) => (prev ?? []).map((c) => (c.id === id ? saved : c)));
      else setQueued((prev) => new Set(prev).add(id));
      bump(1);
      return true;
    } catch (e) {
      setComments((prev) => (prev ?? []).filter((c) => c.id !== id));
      toast(postErrorMessage(e), 'error');
      return false;
    } finally {
      setSending(false);
    }
  }, [bump, me, post, sending, setComments, toast]);

  const remove = useCallback(async (comment: PostComment): Promise<boolean> => {
    if (!post) return false;
    try {
      await removeComment(post.id, comment.id);
      setComments((prev) => (prev ?? []).filter((c) => c.id !== comment.id));
      emitPostChange({
        id: post.id,
        patch: { comment_count: Math.max(0, post.comment_count - 1), preview_comments: post.preview_comments.filter((c) => c.id !== comment.id) },
      });
      return true;
    } catch (e) {
      toast(postErrorMessage(e), 'error');
      return false;
    }
  }, [post, setComments, toast]);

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
