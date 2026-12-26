import { describe, expect, it, vi } from 'vitest';
import { appleLink } from './apple.ts';

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
  'sign',
  'verify',
]);
/** Made fresh for each run, and put together here so it never looks like a real one in the code. */
const line = (what: string) => `-----${what} PRIVATE KEY-----`;
const made = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString(
  'base64',
);
const pem = [line('BEGIN'), made, line('END')].join('\\n');
const env = {
  APPLE_SIGN_IN_KEY: pem,
  APPLE_SIGN_IN_KEY_ID: 'ABC123DEFG',
  APPLE_TEAM_ID: 'TEAM123456',
};

describe('ending Sign in with Apple', () => {
  it('is off without a key, and says so when only half is set', () => {
    expect(appleLink({})).toBeNull();
    expect(() => appleLink({ APPLE_SIGN_IN_KEY: pem })).toThrow();
  });
  it('trades a code for a token, signed the way Apple wants', async () => {
    const ask = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ refresh_token: 'r1', access_token: 'a1' })),
    );
    expect(await appleLink(env, ask)?.token('c1')).toBe('r1');
    const [url, sent] = ask.mock.calls[0] ?? [];
    expect(url).toBe('https://appleid.apple.com/auth/token');
    const form = new URLSearchParams(sent?.body as string);
    expect(form.get('grant_type')).toBe('authorization_code');
    const [head = '', body = '', signature = ''] = (form.get('client_secret') ?? '').split('.');
    expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({
      alg: 'ES256',
      kid: 'ABC123DEFG',
    });
    expect(JSON.parse(Buffer.from(body, 'base64url').toString())).toMatchObject({
      iss: 'TEAM123456',
      aud: 'https://appleid.apple.com',
      sub: form.get('client_id'),
    });
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        pair.publicKey,
        Buffer.from(signature, 'base64url'),
        Buffer.from(`${head}.${body}`),
      ),
    ).toBe(true);
  });
  it('revokes, and reports a refusal', async () => {
    const yes = vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status: 200 })));
    await appleLink(env, yes)?.revoke('r1');
    expect(yes.mock.calls[0]?.[1]?.body as string).toContain('token=r1');
    const no = () => Promise.resolve(Response.json({ error: 'invalid_client' }, { status: 400 }));
    await expect(appleLink(env, no)?.revoke('r1')).rejects.toThrow('invalid_client');
  });
});
