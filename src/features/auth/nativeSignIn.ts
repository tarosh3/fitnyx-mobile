import * as ExpoCrypto from 'expo-crypto';

import { SocialLogin } from '@/modules/social-login';
import { supabase } from '@/src/lib/supabase';

// Public identifiers, not secrets: each is sent in the browser sign-in URL or
// shipped inside every app that uses it.
/** The Google client set in Supabase. Tokens are issued for it, so it must match. */
const GOOGLE_WEB_CLIENT_ID = '64887569338-iphft92o8i814c7bg1dq5occ0c2prmmb.apps.googleusercontent.com';
const FACEBOOK_APP_ID = '25837058395948429';
/**
 * Facebook console → App settings → Advanced → Client token. While it's empty,
 * Facebook signs in through the browser.
 */
const FACEBOOK_CLIENT_TOKEN = '';

export type SocialProvider = 'google' | 'facebook';

/**
 * Signs in with the phone's own Google account list or the Facebook app
 * (Android). `unavailable` means the caller should use the browser instead: no
 * native module (iOS, an older app version), no account or app on the phone,
 * or the provider's console isn't set up for this build's signing key.
 */
export async function nativeSignIn(provider: SocialProvider): Promise<'signed-in' | 'cancelled' | 'unavailable'> {
  if (!SocialLogin || (provider === 'facebook' && !FACEBOOK_CLIENT_TOKEN)) return 'unavailable';

  let token: string;
  let nonce: string | undefined;
  try {
    if (provider === 'google') {
      nonce = ExpoCrypto.randomUUID();
      // Google puts the hash in the token; Supabase hashes the nonce and compares.
      const hashed = await ExpoCrypto.digestStringAsync(ExpoCrypto.CryptoDigestAlgorithm.SHA256, nonce);
      token = await SocialLogin.signInWithGoogle(GOOGLE_WEB_CLIENT_ID, hashed);
    } else {
      token = await SocialLogin.signInWithFacebook(FACEBOOK_APP_ID, FACEBOOK_CLIENT_TOKEN);
    }
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_SOCIAL_LOGIN_CANCELLED') return 'cancelled';
    console.warn(`In-app ${provider} sign in unavailable, using the browser:`, (error as Error).message);
    return 'unavailable';
  }

  const { error } = await supabase.auth.signInWithIdToken({ provider, token, nonce });
  if (!error) return 'signed-in';
  // Supabase refused the token itself: the browser can still sign them in.
  if (error.status === 400) {
    console.warn(`Supabase refused the ${provider} token, using the browser:`, error.message);
    return 'unavailable';
  }
  throw error;
}
