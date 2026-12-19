import { supabase } from '@/src/lib/supabase';

const mockFetch = jest.fn();
global.fetch = mockFetch;

const { fetchWithAuth, isAuthError, _registerAuthFailureHandler, _resetAuthInvalidated } = require('../api');
const { clearSessionId, getSessionId, registerSession } = require('../api/auth');
const { _resetServerStatus } = require('../serverStatus');

type Reply = { status: number; body: unknown };
const reply = ({ status, body }: Reply) => ({
  ok: status < 400, status, statusText: '', text: () => Promise.resolve(JSON.stringify(body)),
});

/** A server with one live session, like ours: registering revokes the one before. */
function fakeServer(opts: { live?: string; expired?: string[]; register?: () => Reply | Error; delay?: () => number } = {}) {
  const state = { live: opts.live ?? '', registrations: 0 };
  mockFetch.mockImplementation(async (url: string, init: { headers: Record<string, string> }) => {
    const pause = () => new Promise((r) => setTimeout(r, opts.delay?.() ?? 0));
    if (url.endsWith('/health')) return reply({ status: 200, body: {} });
    if (url.endsWith('/auth/session')) {
      state.registrations += 1;
      const custom = opts.register?.();
      await pause();
      if (custom instanceof Error) throw custom;
      if (custom) return reply(custom);
      state.live = `new-${state.registrations}`;
      return reply({ status: 200, body: { session_id: state.live } });
    }
    await pause();
    const id = init.headers['X-Session-ID'];
    const answer = !id ? { status: 401, body: { code: 'SESSION_MISSING' } }
      : opts.expired?.includes(id) ? { status: 401, body: { code: 'SESSION_EXPIRED' } }
        : id !== state.live ? { status: 401, body: { code: 'SESSION_REVOKED' } }
          : { status: 200, body: { id } };
    await pause();
    return reply(answer);
  });
  return state;
}

describe('session renewal', () => {
  const onFailure = jest.fn();
  const useSession = async (id: string | null) => {
    await clearSessionId();
    if (!id) return;
    mockFetch.mockResolvedValueOnce(reply({ status: 200, body: { session_id: id } }));
    await registerSession('jwt');
  };

  beforeEach(() => {
    jest.clearAllMocks();
    _resetAuthInvalidated();
    _resetServerStatus();
    _registerAuthFailureHandler(onFailure);
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: { access_token: 'jwt' } }, error: null });
  });
  afterAll(() => _resetServerStatus());

  it('registers once when many requests hit an expired session, and signs no one out', async () => {
    for (let run = 0; run < 20; run += 1) {
      await useSession('old');
      const server = fakeServer({ live: 'old', expired: ['old'], delay: () => Math.random() * 8 });
      const results = await Promise.all(Array.from({ length: 16 }, async (_, i) => {
        await new Promise((r) => setTimeout(r, Math.random() * 20));
        return fetchWithAuth(`/r${i}`);
      }));
      expect(results.every((r) => r.id === 'new-1')).toBe(true);
      expect(server.registrations).toBe(1);
    }
    expect(onFailure).not.toHaveBeenCalled();
  });

  it('keeps the user signed in when the server is down while renewing', async () => {
    await useSession('old');
    const server = fakeServer({ live: 'old', expired: ['old'], register: () => new TypeError('Network request failed') });
    const error = await fetchWithAuth('/x').catch((e: unknown) => e);
    expect((error as Error).name).toBe('NetworkUnavailableError');
    expect(isAuthError(error)).toBe(false);
    expect(onFailure).not.toHaveBeenCalled();
    expect(server.registrations).toBe(1);

    fakeServer({ live: 'old', expired: ['old'], register: () => ({ status: 503, body: { error: 'trouble' } }) });
    expect(isAuthError(await fetchWithAuth('/x').catch((e: unknown) => e))).toBe(false);

    fakeServer({ live: 'old', expired: ['old'] });
    await expect(fetchWithAuth('/x')).resolves.toEqual({ id: 'new-1' });
  });

  it('signs out when the server refuses the account, or another device took over', async () => {
    await useSession('old');
    fakeServer({ live: 'old', expired: ['old'], register: () => ({ status: 401, body: { error: 'Invalid or expired token' } }) });
    expect(isAuthError(await fetchWithAuth('/x').catch((e: unknown) => e))).toBe(true);
    expect(onFailure).toHaveBeenCalledWith('expired');

    _resetAuthInvalidated();
    onFailure.mockClear();
    await useSession('mine');
    const server = fakeServer({ live: 'other-device' });
    expect(isAuthError(await fetchWithAuth('/x').catch((e: unknown) => e))).toBe(true);
    expect(onFailure).toHaveBeenCalledWith('session_revoked');
    expect(server.registrations).toBe(0);
  });

  it('does not replay a POST, but the next call uses the new session', async () => {
    await useSession('old');
    fakeServer({ live: 'old', expired: ['old'] });
    const error = await fetchWithAuth('/x', { method: 'POST' }).catch((e: unknown) => e);
    expect((error as { status: number }).status).toBe(401);
    expect(isAuthError(error)).toBe(false);
    await expect(fetchWithAuth('/x', { method: 'POST' })).resolves.toEqual({ id: 'new-1' });
  });

  it('drops a registration that finishes after sign-out', async () => {
    await useSession(null);
    fakeServer({ delay: () => 5 });
    const late = registerSession('jwt').catch((e: unknown) => e);
    await clearSessionId();
    expect(await late).toBeInstanceOf(Error);
    expect(await getSessionId()).toBeFalsy();
  });
});
