import { supabase } from '@/src/lib/supabase';

const mockFetch = jest.fn();
global.fetch = mockFetch;

const mockGetItem = jest.fn();
jest.mock('@/src/lib/secureStorage', () => ({
  secureStorage: { getItem: (k: string) => mockGetItem(k), setItem: jest.fn(), removeItem: jest.fn() },
}));

const { endBackendSession } = require('../api/auth');

beforeEach(() => {
  jest.clearAllMocks();
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: { access_token: 'jwt' } }, error: null });
  mockGetItem.mockResolvedValue('sess-1');
});

describe('endBackendSession', () => {
  it('deletes this device session with its id and token', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 204 });
    await endBackendSession();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toMatch(/\/auth\/session$/);
    expect(init.method).toBe('DELETE');
    expect(init.headers).toEqual({ Authorization: 'Bearer jwt', 'X-Session-ID': 'sess-1' });
  });

  it('never throws: offline, or an older backend without the route', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network request failed'));
    await expect(endBackendSession()).resolves.toBeUndefined();
    mockFetch.mockResolvedValueOnce({ ok: false, status: 405 });
    await expect(endBackendSession()).resolves.toBeUndefined();
  });

  it('sends nothing without a session id', async () => {
    mockGetItem.mockResolvedValue(null);
    await endBackendSession();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
