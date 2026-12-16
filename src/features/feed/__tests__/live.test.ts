import type { Post, PostComment } from '@/src/lib/api/posts';

jest.mock('@/src/lib/cache', () => ({ cacheKeys: { post: (...a: string[]) => a.join(':') }, cacheSet: () => Promise.resolve() }));

import {
  authorHidden, commentDeleted, commentFailed, commentQueued, commentSending, commentSent, knownPost, postGone, propsFaces, reconcile, reconcileComments, reconcileSaved,
  setLiveOwner, settleProps, tapProps, tick, undoProps,
} from '../live';

const me = { id: 'me', username: 'me', name: null, avatar_url: '' };
const asha = { id: 'u2', username: 'asha', name: 'Asha Rao', avatar_url: '' };
const post = (over: Partial<Post> = {}): Post => ({
  id: 'p1', kind: 'workout', author: asha, mine: false, source_id: 's', title: null, caption: '', visibility: 'friends', show_map: true, pr_count: 0,
  props_count: 3, comment_count: 0, gave_props: false, created_at: '2026-12-16T10:00:00Z', preview_comments: [], ...over,
});
const comment = (id: string, body = id, author = me): PostComment => ({ id, post_id: 'p1', author, body, created_at: '2026-12-16T10:00:00Z' });

beforeEach(() => {
  setLiveOwner('nobody');
  setLiveOwner('me');
});

describe('reconcile', () => {
  it('keeps a tap over a read that began before it settled, then trusts the server again', () => {
    reconcile(post(), tick());
    const before = tick();
    tapProps(post(), true);
    expect(reconcile(post(), tick())).toMatchObject({ gave_props: true, props_count: 4 }); // still being sent
    settleProps('p1', true, 4);
    expect(reconcile(post(), before)).toMatchObject({ gave_props: true, props_count: 4 });
    // The server already counted it: not twice.
    expect(reconcile(post({ gave_props: true, props_count: 9 }), before)).toMatchObject({ gave_props: true, props_count: 9 });
    expect(reconcile(post({ props_count: 1 }), tick())).toMatchObject({ gave_props: false, props_count: 1 });
  });

  it('goes back to what the server has when a tap is refused', () => {
    reconcile(post(), tick());
    tapProps(post(), true);
    undoProps('p1', false);
    expect(knownPost('p1')).toMatchObject({ gave_props: false, props_count: 3 });
  });

  it('shows a comment once, before and after the server has it', () => {
    reconcile(post(), tick());
    const before = tick();
    const draft = comment('draft', 'Strong!');
    commentSending(draft);
    expect(knownPost('p1')).toMatchObject({ comment_count: 1, preview_comments: [draft] });
    const saved = comment('srv', 'Strong!');
    // A read that already has it, before this phone heard back.
    expect(reconcile(post({ comment_count: 1, preview_comments: [saved] }), tick())?.comment_count).toBe(1);
    expect(reconcileComments('p1', [saved], tick())).toEqual([saved]);
    commentSent(draft, saved);
    expect(reconcile(post(), before)).toMatchObject({ comment_count: 1, preview_comments: [saved] });
    expect(reconcileComments('p1', [], before)).toEqual([saved]);
    expect(reconcileComments('p1', [], tick())).toEqual([]);
  });

  it('takes a refused or deleted comment off, also from a late read', () => {
    reconcile(post(), tick());
    const draft = comment('draft');
    commentSending(draft);
    commentFailed(draft);
    expect(knownPost('p1')).toMatchObject({ comment_count: 0, preview_comments: [] });
    const c1 = comment('c1');
    reconcile(post({ comment_count: 1, preview_comments: [c1] }), tick());
    const before = tick();
    commentDeleted(c1);
    expect(knownPost('p1')?.comment_count).toBe(0);
    expect(reconcile(post({ comment_count: 1, preview_comments: [c1] }), before)).toMatchObject({ comment_count: 0, preview_comments: [] });
    expect(reconcileComments('p1', [c1], before)).toEqual([]);
  });

  it('leaves a queued comment to the offline queue', () => {
    reconcile(post(), tick());
    commentSending(comment('draft'));
    commentQueued(comment('draft'));
    expect(knownPost('p1')?.comment_count).toBe(1);
    expect(reconcileComments('p1', [], 0)).toEqual([]);
  });

  it('never brings back a deleted post or a muted person', () => {
    const before = tick();
    postGone('p1');
    expect(reconcile(post(), before)).toBeNull();
    expect(reconcileSaved(post())).toBeNull();
    expect(reconcile(post(), tick())).not.toBeNull();
    const again = tick();
    authorHidden('u2');
    expect(reconcile(post({ id: 'p2' }), again)).toBeNull();
  });

  it('a saved copy never replaces a newer one, and another account starts clean', () => {
    reconcile(post({ props_count: 8 }), tick());
    expect(reconcileSaved(post())?.props_count).toBe(8);
    setLiveOwner('someone');
    expect(knownPost('p1')).toBeNull();
  });
});

it('puts you first among the faces', () => {
  expect(propsFaces(post({ gave_props: true, props_from: [asha] }), me).map((a) => a.id)).toEqual(['me', 'u2']);
  expect(propsFaces(post({ props_from: [asha] }), me).map((a) => a.id)).toEqual(['u2']);
  expect(propsFaces(post(), me)).toEqual([]);
});

it('keeps unchanged cards stable across reads and updates changed posts', () => {
  const first = reconcile(post(), tick());
  expect(reconcile(post({ author: { ...asha } }), tick())).toBe(first);
  const changed = reconcile(post({ author: { ...asha }, props_count: 42 }), tick());
  expect(changed).not.toBe(first);
  expect(changed?.author).toBe(first?.author);
  expect(changed?.props_count).toBe(42);
});
