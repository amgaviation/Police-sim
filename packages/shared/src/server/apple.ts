import { identity } from '../identity.ts';
import { needed } from './config.ts';

/**
 * Sign in with Apple, for ending it. Apple requires an app to revoke a member's token when they delete their account,
 * so the token is fetched once at sign-in and kept until then.
 * https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens
 */
export interface AppleLink {
  /** Trades the code the phone got, good for five minutes and once, for the token that ends the link. */
  token(code: string): Promise<string>;
  revoke(token: string): Promise<void>;
}

const encoded = (bytes: string | ArrayBuffer) =>
  btoa(typeof bytes === 'string' ? bytes : String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

/** Null while the button is off: no key has been set. */
export function appleLink(
  env: Readonly<Record<string, string | undefined>>,
  ask: typeof fetch = fetch,
): AppleLink | null {
  if (!env['APPLE_SIGN_IN_KEY']) return null;
  const team = needed(env, 'APPLE_TEAM_ID');
  const kid = needed(env, 'APPLE_SIGN_IN_KEY_ID');
  const pem = needed(env, 'APPLE_SIGN_IN_KEY').replaceAll('\\n', '\n');
  const key = crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  /** Good for five minutes. Apple allows six months, but nothing needs it. */
  async function secret() {
    const now = Math.floor(Date.now() / 1000);
    const body = `${encoded(JSON.stringify({ alg: 'ES256', kid }))}.${encoded(
      JSON.stringify({
        iss: team,
        iat: now,
        exp: now + 300,
        aud: 'https://appleid.apple.com',
        sub: identity.bundleId,
      }),
    )}`;
    const signed = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      await key,
      new TextEncoder().encode(body),
    );
    return `${body}.${encoded(signed)}`;
  }
  async function post(path: string, form: Record<string, string>) {
    const response = await ask(`https://appleid.apple.com/auth/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: identity.bundleId,
        client_secret: await secret(),
        ...form,
      }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    const answer = (text ? JSON.parse(text) : {}) as { refresh_token?: string; error?: string };
    if (!response.ok) throw new Error(`Apple said ${answer.error ?? response.status}`);
    return answer;
  }
  return {
    async token(code) {
      const { refresh_token } = await post('token', { grant_type: 'authorization_code', code });
      if (!refresh_token) throw new Error('Apple sent no token');
      return refresh_token;
    },
    // Apple answers the same for a token that was already revoked.
    async revoke(token) {
      await post('revoke', { token, token_type_hint: 'refresh_token' });
    },
  };
}
