import { supabase } from '@/src/lib/supabase';
import { nativeSignIn } from '../nativeSignIn';

const mockGoogle = jest.fn();
const mockFacebook = jest.fn();
const mockModule: { SocialLogin: unknown } = { SocialLogin: null };
jest.mock('@/modules/social-login', () => ({
  get SocialLogin() {
    return mockModule.SocialLogin;
  },
}));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  randomUUID: () => 'raw-nonce',
  digestStringAsync: async (_algorithm: string, value: string) => `hash(${value})`,
}));
jest.mock('@/src/lib/supabase', () => ({ supabase: { auth: { signInWithIdToken: jest.fn() } } }));

const withIdToken = supabase.auth.signInWithIdToken as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockModule.SocialLogin = { signInWithGoogle: mockGoogle, signInWithFacebook: mockFacebook };
  mockGoogle.mockResolvedValue('id-token');
  withIdToken.mockResolvedValue({ error: null });
});

describe('nativeSignIn', () => {
  it('gives Google the hashed nonce and Supabase the raw one', async () => {
    await expect(nativeSignIn('google')).resolves.toBe('signed-in');
    expect(mockGoogle).toHaveBeenCalledWith(expect.stringMatching(/\.apps\.googleusercontent\.com$/), 'hash(raw-nonce)');
    expect(withIdToken).toHaveBeenCalledWith({ provider: 'google', token: 'id-token', nonce: 'raw-nonce' });
  });

  it('signs in with the Facebook app, without a nonce', async () => {
    mockFacebook.mockResolvedValue('fb-token');
    await expect(nativeSignIn('facebook')).resolves.toBe('signed-in');
    expect(mockFacebook).toHaveBeenCalledWith(expect.stringMatching(/^\d+$/), expect.stringMatching(/^[0-9a-f]{32}$/));
    expect(withIdToken).toHaveBeenCalledWith({ provider: 'facebook', token: 'fb-token', nonce: undefined });
  });

  it('falls back to the browser without the native module (iOS, older builds)', async () => {
    mockModule.SocialLogin = null;
    await expect(nativeSignIn('google')).resolves.toBe('unavailable');
    expect(withIdToken).not.toHaveBeenCalled();
  });

  it('tells a closed account list apart from one that cannot work', async () => {
    mockGoogle.mockRejectedValueOnce({ code: 'ERR_SOCIAL_LOGIN_CANCELLED' });
    await expect(nativeSignIn('google')).resolves.toBe('cancelled');
    mockGoogle.mockRejectedValueOnce({ code: 'ERR_SOCIAL_LOGIN_UNAVAILABLE', message: 'No credentials' });
    await expect(nativeSignIn('google')).resolves.toBe('unavailable');
  });

  it('falls back when Supabase refuses the token, but reports a lost connection', async () => {
    withIdToken.mockResolvedValueOnce({ error: { status: 400, message: 'Bad ID token' } });
    await expect(nativeSignIn('google')).resolves.toBe('unavailable');
    const offline = { status: 0, message: 'Network request failed' };
    withIdToken.mockResolvedValueOnce({ error: offline });
    await expect(nativeSignIn('google')).rejects.toBe(offline);
  });
});
