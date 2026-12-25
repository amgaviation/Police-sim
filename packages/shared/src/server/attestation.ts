import { Buffer } from 'node:buffer';
import * as appAttest from 'node-app-attest';
import { identity } from '../identity.ts';
import type { ProviderConfig } from '../providers.ts';
import { needed } from './config.ts';

// The library is written in JavaScript, and its own types differ between tools. This is what it documents.
const { verifyAttestation, verifyAssertion } = appAttest as unknown as {
  verifyAttestation: (given: object) => { publicKey: string };
  verifyAssertion: (given: object) => { signCount: number };
};

/** What the phone sends to show that it runs our real app. */
export interface Proof {
  platform: 'ios' | 'android';
  /** iPhone: the key's name, and what Apple signed for it the first time. */
  key?: string | undefined;
  attestation?: string | undefined;
  assertion?: string | undefined;
  /** Android: the answer from Google Play. */
  token?: string | undefined;
}
export interface KnownKey {
  key_id: string;
  public_key: string;
  used_count: number;
}
export interface Proved {
  key?: string;
  publicKey?: string;
  used?: number;
}
export interface Attestation {
  fake: boolean;
  /** Null when the proof does not hold. */
  check(proof: Proof, challenge: string, known: KnownKey | null): Promise<Proved | null>;
}

type Env = Readonly<Record<string, string | undefined>>;
type Fields = Record<string, unknown>;
const part = (value: unknown) => (value && typeof value === 'object' ? (value as Fields) : {});
const base64url = (value: string | ArrayBuffer) =>
  Buffer.from(typeof value === 'string' ? value : new Uint8Array(value)).toString('base64url');

/** A short-lived Google token for the service account in GOOGLE_PLAY_SERVICE_ACCOUNT. */
async function googleToken(account: Fields, send: typeof fetch): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claims = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(
    JSON.stringify({
      iss: account['client_email'],
      scope: 'https://www.googleapis.com/auth/playintegrity',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 600,
    }),
  )}`;
  const pem = String(account['private_key']).replace(/-----[^-]+-----|\s/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8',
    new Uint8Array(Buffer.from(pem, 'base64')),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(claims),
  );
  const response = await send('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${claims}.${base64url(signature)}`,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const { access_token } = (await response.json()) as { access_token?: string };
  if (!response.ok || !access_token) throw new Error(`Google answered ${response.status}`);
  return access_token;
}

/** Whether Google's answer is about our app, on a real phone, for this challenge, just now. */
export function trusts(answer: Fields, app: string, challenge: string, now = Date.now()): boolean {
  const payload = part(answer['tokenPayloadExternal']);
  const asked = part(payload['requestDetails']);
  const device = part(payload['deviceIntegrity'])['deviceRecognitionVerdict'];
  return (
    asked['requestPackageName'] === app &&
    asked['requestHash'] === challenge &&
    Math.abs(now - Number(asked['timestampMillis'])) < 5 * 60_000 &&
    part(payload['appIntegrity'])['appRecognitionVerdict'] === 'PLAY_RECOGNIZED' &&
    Array.isArray(device) &&
    device.includes('MEETS_DEVICE_INTEGRITY')
  );
}

export function platform(
  env: Env,
  send: typeof fetch = fetch,
  app = identity.bundleId,
): Attestation {
  const teamIdentifier = needed(env, 'APPLE_TEAM_ID');
  const account = JSON.parse(needed(env, 'GOOGLE_PLAY_SERVICE_ACCOUNT')) as Fields;
  const mine = { bundleIdentifier: app, teamIdentifier };

  function apple(proof: Proof, challenge: string, known: KnownKey | null): Proved | null {
    if (!proof.key) return null;
    try {
      if (proof.attestation) {
        const { publicKey } = verifyAttestation({
          ...mine,
          attestation: Buffer.from(proof.attestation, 'base64'),
          challenge,
          keyId: proof.key,
          allowDevelopmentEnvironment: env['APP_ENV'] !== 'production',
        });
        return { key: proof.key, publicKey, used: 0 };
      }
      if (!proof.assertion || known?.key_id !== proof.key) return null;
      const { signCount } = verifyAssertion({
        ...mine,
        assertion: Buffer.from(proof.assertion, 'base64'),
        payload: challenge,
        publicKey: known.public_key,
        signCount: known.used_count,
      });
      return { used: signCount };
    } catch {
      return null;
    }
  }
  async function google(proof: Proof, challenge: string) {
    if (!proof.token) return null;
    const response = await send(
      `https://playintegrity.googleapis.com/v1/${app}:decodeIntegrityToken`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await googleToken(account, send)}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ integrity_token: proof.token }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (response.status === 400) return null;
    if (!response.ok) throw new Error(`Play Integrity answered ${response.status}`);
    return trusts((await response.json()) as Fields, app, challenge) ? {} : null;
  }
  return {
    fake: false,
    check: (proof, challenge, known) =>
      proof.platform === 'ios'
        ? Promise.resolve(apple(proof, challenge, known))
        : google(proof, challenge),
  };
}

export const attestation = (providers: ProviderConfig, env: Env): Attestation =>
  providers.attestation === 'platform'
    ? platform(env)
    : {
        fake: true,
        check: (proof, challenge) =>
          Promise.resolve(proof.token === `fake:${challenge}` ? {} : null),
      };
