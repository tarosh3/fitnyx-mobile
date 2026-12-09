import { useCallback } from 'react';

import { useToast } from '@/src/features/workouts/ui/Toast';
import { haptic } from '@/src/lib/haptics';
import { deletePost, reportContent, setMuted, updatePost, type Post, type ReportReason, type UpdatePostInput } from '@/src/lib/api/posts';
import { cacheInvalidate } from '@/src/lib/cache';
import { cacheKeys } from '@/src/lib/cache/keys';
import { useAuth } from '@/src/providers/AuthProvider';
import { emitPostChange } from './data';
import { postErrorMessage } from './model';
import { sendProps } from './queue';

/**
 * What a person can do to a post, shared by the feed, Home and the post page.
 * Props are optimistic and work offline; the rest need a connection.
 */
export function usePostActions() {
  const toast = useToast();
  const { user } = useAuth();

  const setProps = useCallback(async (post: Post, on: boolean) => {
    if (post.gave_props === on) return;
    haptic.light();
    const patch = { gave_props: on, props_count: Math.max(0, post.props_count + (on ? 1 : -1)) };
    emitPostChange({ id: post.id, patch });
    try {
      await sendProps(post.id, on);
    } catch (e) {
      emitPostChange({ id: post.id, patch: { gave_props: post.gave_props, props_count: post.props_count } });
      toast(postErrorMessage(e), 'error');
    }
  }, [toast]);

  const toggleProps = useCallback((post: Post) => setProps(post, !post.gave_props), [setProps]);
  /** Double tap only ever gives props, never takes them back. */
  const giveProps = useCallback((post: Post) => setProps(post, true), [setProps]);

  const edit = useCallback(async (post: Post, input: UpdatePostInput): Promise<Post | null> => {
    try {
      const next = await updatePost(post.id, input);
      emitPostChange({ id: post.id, patch: next });
      toast('Post updated', 'success');
      return next;
    } catch (e) {
      toast(postErrorMessage(e), 'error');
      return null;
    }
  }, [toast]);

  const remove = useCallback(async (post: Post): Promise<boolean> => {
    try {
      await deletePost(post.id);
      // The Roam / workout page reads this link: without it, it kept offering "View post" for a deleted post.
      if (user) await cacheInvalidate(cacheKeys.postForSource(user.id, post.source_id)).catch(() => undefined);
      emitPostChange({ id: post.id, removed: true });
      toast('Post deleted. Your ' + (post.kind === 'roam' ? 'Roam' : 'workout') + ' is still saved.', 'success');
      return true;
    } catch (e) {
      toast(postErrorMessage(e), 'error');
      return false;
    }
  }, [toast, user]);

  /** Reports a post (or a comment); the reported post leaves the reporter's feed at once. */
  const report = useCallback(async (target: { post?: Post; commentId?: string }, reason: ReportReason): Promise<boolean> => {
    try {
      await reportContent({ post_id: target.post?.id, comment_id: target.commentId, reason });
      if (target.post) emitPostChange({ id: target.post.id, removed: true });
      return true;
    } catch (e) {
      toast(postErrorMessage(e), 'error');
      return false;
    }
  }, [toast]);

  const mute = useCallback(async (post: Post): Promise<boolean> => {
    try {
      await setMuted(post.author.id, true);
      emitPostChange({ id: post.id, hideAuthor: post.author.id });
      return true;
    } catch (e) {
      toast(postErrorMessage(e), 'error');
      return false;
    }
  }, [toast]);

  return { toggleProps, giveProps, edit, remove, report, mute };
}
