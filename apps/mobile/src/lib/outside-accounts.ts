import * as Apple from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { endApple, startApple } from './apple-step';
import { answerOf, backend } from './backend';
import { accountChanged } from './changes';

/** Resolves to false when the person backs out. */
export async function signInWithApple(): Promise<boolean> {
  // Apple signs the hash; Auth checks it against the original, so a stolen token is useless.
  const nonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  let token: string | null;
  let code: string | null;
  try {
    const credential = await Apple.signInAsync({
      requestedScopes: [Apple.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
    token = credential.identityToken;
    code = credential.authorizationCode;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_REQUEST_CANCELED') {
      return false;
    }
    throw error;
  }
  if (!token || !code) throw new Error('Apple returned no token');
  await startApple();
  try {
    const { error } = await backend.auth.signInWithIdToken({ provider: 'apple', token, nonce });
    if (error) throw error;
    // Apple wants the link ended when the account is deleted, and this code, good for five minutes, is what makes that possible.
    const kept = await backend.functions.invoke<unknown>('apple', { body: { code } });
    if (kept.error) {
      const why = await answerOf(kept.error);
      await backend.auth.signOut({ scope: 'local' });
      throw new Error(why);
    }
  } finally {
    await endApple();
  }
  accountChanged.tell();
  return true;
}

export async function signInWithGoogle(): Promise<boolean> {
  const redirectTo = Linking.createURL('sign-in');
  const { data, error } = await backend.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return false;
  const code = Linking.parse(result.url).queryParams?.['code'];
  if (typeof code !== 'string') throw new Error('Google returned no code');
  // The other half of this exchange never left the phone, so an intercepted link is useless.
  const exchanged = await backend.auth.exchangeCodeForSession(code);
  if (exchanged.error) throw exchanged.error;
  return true;
}
