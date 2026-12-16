import { requireOptionalNativeModule } from 'expo';

// Native side: android/.../SocialLoginModule.kt. Null on iOS, web, Jest and in
// app versions built before the module existed (an OTA update can reach those).
//
// Rejections carry a `code`:
//   ERR_SOCIAL_LOGIN_CANCELLED    the user closed it: stay on the form
//   ERR_SOCIAL_LOGIN_UNAVAILABLE  it can't work here: use the browser instead
interface SocialLoginNative {
  /** Google's account list. `hashedNonce` = SHA-256 hex of the nonce given to Supabase. Resolves an ID token. */
  signInWithGoogle(webClientId: string, hashedNonce: string): Promise<string>;
  /** The installed Facebook app's approval screen. Resolves an ID token. */
  signInWithFacebook(appId: string, clientToken: string): Promise<string>;
}

export const SocialLogin = requireOptionalNativeModule<SocialLoginNative>('SocialLogin');
