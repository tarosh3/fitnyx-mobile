import type { Post } from '@/src/lib/api/posts';
import { settleProps, tapProps, undoProps, wantedProps } from './live';
import { sendProps } from './queue';

const sending = new Set<string>();

/**
 * Gives props or takes them back: shown at once, then sent. One request at a
 * time per post. Taps while it's on its way only change what is wanted, so fast
 * tapping can't reach the server out of order and end on the wrong answer.
 * Rejects when the server refuses (the tap is taken back first).
 */
export async function changeProps(post: Post, on: boolean): Promise<void> {
  if (!tapProps(post, on) || sending.has(post.id)) return;
  sending.add(post.id);
  let server = !on;
  let count: number | null = null;
  try {
    for (let want = on; want !== server; want = wantedProps(post.id) ?? server) {
      ({ count } = await sendProps(post.id, want));
      server = want;
    }
    settleProps(post.id, server, count);
  } catch (e) {
    undoProps(post.id, server);
    throw e;
  } finally {
    sending.delete(post.id);
  }
}
