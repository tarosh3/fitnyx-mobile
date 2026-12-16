import type { OfflineMutation } from '@/src/lib/cache/indexeddb';

const mockQueue: OfflineMutation[] = [];
const mockApi = {
  createPost: jest.fn(),
  setPostProps: jest.fn(),
  addComment: jest.fn(),
  deleteComment: jest.fn(),
};
const mockMappings = new Map<string, string>();
const mockCache = new Map<string, unknown>();

jest.mock('@/src/lib/cache/indexeddb', () => ({
  getOfflineQueue: async () => [...mockQueue],
  addToOfflineQueue: async (m: Omit<OfflineMutation, 'id' | 'timestamp'>) => {
    mockQueue.push({ ...m, id: String(mockQueue.length + 1), timestamp: Date.now() });
  },
  updateOfflineQueue: async (fn: (q: OfflineMutation[]) => OfflineMutation[]) => {
    const next = fn([...mockQueue]);
    mockQueue.length = 0;
    mockQueue.push(...next);
  },
}));
jest.mock('@/src/lib/api', () => ({ isAuthError: (e: { isAuthError?: boolean }) => !!e?.isAuthError }));
jest.mock('@/src/lib/api/posts', () => ({
  createPost: (...a: unknown[]) => mockApi.createPost(...a),
  setPostProps: (...a: unknown[]) => mockApi.setPostProps(...a),
  addComment: (...a: unknown[]) => mockApi.addComment(...a),
  deleteComment: (...a: unknown[]) => mockApi.deleteComment(...a),
}));
jest.mock('@/src/lib/offline/offlineStore', () => ({
  isOfflineId: (id: string) => id.startsWith('offline-'),
  resolveId: async (id: string) => mockMappings.get(id) ?? id,
}));
jest.mock('@/src/lib/cache', () => ({
  cacheKeys: { postForSource: (u: string, s: string) => `pfs:${u}:${s}` },
  cacheSet: async (k: string, v: unknown) => { mockCache.set(k, v); },
}));

import { pendingPostChanges, publishPost, removeComment, sendComment, sendProps } from '../queue';
import { sendQueuedPostChange } from '../sync';

const offline = () => Object.assign(new Error('Network request failed'), {});
const http = (status: number, code?: string, data?: unknown) => Object.assign(new Error(code ?? 'x'), { status, code, data });
const input = (source_id: string) => ({ user_id: 'me', client_post_id: 'cp1', kind: 'workout' as const, source_id, title: 'Leg day' });
const serverPost = { id: 'post-1' };

beforeEach(() => {
  mockQueue.length = 0;
  mockMappings.clear();
  mockCache.clear();
  Object.values(mockApi).forEach((f) => f.mockReset());
});

describe('publishPost', () => {
  it('posts a saved source at once, without the user id', async () => {
    mockApi.createPost.mockResolvedValue(serverPost);
    await expect(publishPost(input('sess-1'))).resolves.toEqual({ status: 'posted', post: serverPost });
    expect(mockApi.createPost).toHaveBeenCalledWith({ client_post_id: 'cp1', kind: 'workout', source_id: 'sess-1', title: 'Leg day' });
  });

  it('returns the existing post when the source was posted already', async () => {
    mockApi.createPost.mockRejectedValue(http(409, 'ALREADY_POSTED', { post: serverPost }));
    await expect(publishPost(input('sess-1'))).resolves.toEqual({ status: 'exists', post: serverPost });
  });

  it('queues offline, and a source the server doesn’t know yet without trying', async () => {
    mockApi.createPost.mockRejectedValue(offline());
    await expect(publishPost(input('sess-1'))).resolves.toEqual({ status: 'queued' });
    await expect(publishPost(input('offline-abc'))).resolves.toEqual({ status: 'queued' });
    await expect(publishPost(input('pending-c1'))).resolves.toEqual({ status: 'queued' });
    expect(mockApi.createPost).toHaveBeenCalledTimes(1);
    expect((await pendingPostChanges()).posts.has('offline-abc')).toBe(true);
  });

  it('waits behind a workout whose finish is still queued', async () => {
    mockQueue.push({ id: 'f', type: 'FINISH_SESSION', payload: { sessionId: 'sess-1' }, timestamp: 1 });
    mockApi.createPost.mockRejectedValue(http(404, 'SOURCE_NOT_FOUND'));
    await expect(publishPost(input('sess-1'))).resolves.toEqual({ status: 'queued' });
  });

  it('throws a real refusal', async () => {
    mockApi.createPost.mockRejectedValue(http(404, 'SOURCE_NOT_FOUND'));
    await expect(publishPost(input('sess-1'))).rejects.toMatchObject({ code: 'SOURCE_NOT_FOUND' });
    expect(mockQueue).toHaveLength(0);
  });
});

describe('props and comments', () => {
  it('keeps only the newest queued props tap per post', async () => {
    mockApi.setPostProps.mockRejectedValue(offline());
    await sendProps('p1', true);
    await sendProps('p1', false);
    expect(mockQueue.map((m) => m.payload)).toEqual([{ postId: 'p1', on: false }]);
    mockApi.setPostProps.mockResolvedValue({ gave_props: true, props_count: 4 });
    await expect(sendProps('p1', true)).resolves.toEqual({ queued: false, count: 4 });
    expect(mockQueue).toHaveLength(0);
  });

  it('queues a comment offline, and deleting it drops it without a call', async () => {
    mockApi.addComment.mockRejectedValue(offline());
    await expect(sendComment('p1', 'cc1', 'Strong!')).resolves.toBeNull();
    expect((await pendingPostChanges()).comments.get('p1')).toEqual([{ clientCommentId: 'cc1', body: 'Strong!' }]);
    await removeComment('p1', 'cc1');
    expect(mockQueue).toHaveLength(0);
    expect(mockApi.deleteComment).not.toHaveBeenCalled();
  });

  it('treats deleting a comment that is already gone as done', async () => {
    mockApi.deleteComment.mockRejectedValue(http(404));
    await expect(removeComment('p1', 'c9')).resolves.toBeUndefined();
    expect(mockQueue).toHaveLength(0);
  });
});

describe('sendQueuedPostChange', () => {
  const create = (source_id: string): OfflineMutation => ({ id: 'q', type: 'CREATE_POST', payload: input(source_id), timestamp: 1 });

  it('holds a post until its source has a server id, then posts under that id', async () => {
    await expect(sendQueuedPostChange(create('offline-abc'))).rejects.toThrow('not yet synced');
    mockMappings.set('offline-abc', 'sess-9');
    mockApi.createPost.mockResolvedValue(serverPost);
    await sendQueuedPostChange(create('offline-abc'));
    expect(mockApi.createPost).toHaveBeenCalledWith(expect.objectContaining({ source_id: 'sess-9' }));
    expect(mockCache.get('pfs:me:offline-abc')).toBe('post-1');
    expect(mockCache.get('pfs:me:sess-9')).toBe('post-1');
  });

  it('keeps waiting while the source’s own upload is queued', async () => {
    mockQueue.push({ id: 'a', type: 'SAVE_ACTIVITY', payload: { client_activity_id: 'c1' }, timestamp: 1 });
    mockMappings.set('pending-c1', 'act-1');
    mockApi.createPost.mockRejectedValue(http(404, 'SOURCE_NOT_FOUND'));
    await expect(sendQueuedPostChange(create('pending-c1'))).rejects.toThrow('not yet synced');
  });

  it('drops props or comments for a post that is gone', async () => {
    mockApi.setPostProps.mockRejectedValue(http(404));
    await expect(sendQueuedPostChange({ id: 'x', type: 'SET_PROPS', payload: { postId: 'p1', on: true }, timestamp: 1 })).resolves.toBeUndefined();
  });
});

describe('spam limits', () => {
  it('says "slow down" at once instead of queuing a rate-limited comment or post', async () => {
    mockApi.addComment.mockRejectedValue(http(429, 'COMMENT_REPEAT'));
    await expect(sendComment('p1', 'cc1', 'Strong!')).rejects.toMatchObject({ status: 429 });
    mockApi.createPost.mockRejectedValue(http(429));
    await expect(publishPost(input('s1'))).rejects.toMatchObject({ status: 429 });
    expect(mockQueue).toHaveLength(0);
  });

  it('drops a queued comment the server calls a repeat, keeps one that was only rate-limited', async () => {
    const comment = { id: 'q1', timestamp: 0, type: 'ADD_COMMENT', payload: { postId: 'p1', clientCommentId: 'cc1', body: 'Strong!' } } as OfflineMutation;
    mockApi.addComment.mockRejectedValueOnce(http(429, 'COMMENT_REPEAT'));
    await expect(sendQueuedPostChange(comment)).resolves.toBeUndefined();
    mockApi.addComment.mockRejectedValueOnce(http(429));
    await expect(sendQueuedPostChange(comment)).rejects.toMatchObject({ status: 429 });
  });
});
