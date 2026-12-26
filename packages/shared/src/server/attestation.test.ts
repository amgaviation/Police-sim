import { describe, expect, it } from 'vitest';
import { attestation, platform, trusts } from './attestation.ts';
import { resolveProviders } from '../providers.ts';
// A real answer from Apple for a sample app, from the tests of node-app-attest (MIT).
import real from './fixtures/app-attest.json' with { type: 'json' };

const env = { APPLE_TEAM_ID: 'V8H6LQ9448', GOOGLE_PLAY_SERVICE_ACCOUNT: '{}' };
const app = 'io.uebelacker.AppAttestExample';
const challenge = Buffer.from(real.challenge, 'base64').toString();
const first = { platform: 'ios' as const, key: real.keyId, attestation: real.attestation };

describe('iPhone', () => {
  const apple = platform({ ...env, APP_ENV: 'production' }, fetch, app);
  it('accepts what Apple signed for this app and this challenge', async () => {
    const proved = await apple.check(first, challenge, null);
    expect(proved).toMatchObject({ key: real.keyId, used: 0 });
    expect(proved?.publicKey).toContain('BEGIN PUBLIC KEY');
  });
  it('refuses another challenge, app, or key', async () => {
    expect(await apple.check(first, 'something else', null)).toBeNull();
    expect(await platform(env, fetch, 'com.other').check(first, challenge, null)).toBeNull();
    expect(await apple.check({ ...first, key: 'other' }, challenge, null)).toBeNull();
    expect(await apple.check({ platform: 'ios' }, challenge, null)).toBeNull();
  });

  // A signature made later with the same kind of key, from the same source.
  const payload =
    '{"subject":"Lorem ipsum","message":"Lorem ipsum dolor sit amet, consectetur adipiscing elit."}';
  const later = {
    platform: 'ios' as const,
    key: 'k',
    assertion:
      'omlzaWduYXR1cmVYRzBFAiBB8BGAwkmFCg1M5J0mOYEun0SUN1/lse79/7ypG9WiMQIhAIHvqj7eg59B1PMFX1CN4GMGlsgfFtdL30pHCf7G/dNRcWF1dGhlbnRpY2F0b3JEYXRhWCXKPdw7T3iujcFZbHVrHX0mDSMrNms5PzEbrFbQPRA6rEAAAAAB',
  };
  const known = {
    key_id: 'k',
    public_key:
      '-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEg69t2YzgcPTLUx8Zgu+rbcikeaEL\n8Ppb+HG0QTIulz8YUB9tgv1pDRruWk87nZC3our56pzIWaqXEbaWyamdzA==\n-----END PUBLIC KEY-----\n',
    used_count: 0,
  };
  it('accepts a later signature once', async () => {
    expect(await apple.check(later, payload, known)).toEqual({ used: 1 });
    expect(await apple.check(later, payload, { ...known, used_count: 1 })).toBeNull();
    expect(await apple.check(later, payload, null)).toBeNull();
  });
});

describe('Android', () => {
  const now = 1_800_000_000_000;
  const answer = (change: object = {}) => ({
    tokenPayloadExternal: {
      requestDetails: { requestPackageName: 'app', requestHash: 'c', timestampMillis: String(now) },
      appIntegrity: { appRecognitionVerdict: 'PLAY_RECOGNIZED' },
      deviceIntegrity: { deviceRecognitionVerdict: ['MEETS_DEVICE_INTEGRITY'] },
      ...change,
    },
  });
  it('accepts our app on a real phone, for this challenge, just now', () => {
    expect(trusts(answer(), 'app', 'c', now)).toBe(true);
    expect(trusts(answer(), 'other', 'c', now)).toBe(false);
    expect(trusts(answer(), 'app', 'd', now)).toBe(false);
    expect(trusts(answer(), 'app', 'c', now + 600_000)).toBe(false);
    expect(trusts(answer({ deviceIntegrity: {} }), 'app', 'c', now)).toBe(false);
    expect(
      trusts(
        answer({ appIntegrity: { appRecognitionVerdict: 'UNRECOGNIZED_VERSION' } }),
        'app',
        'c',
        now,
      ),
    ).toBe(false);
  });
});

it('the stand-in needs the right challenge too', async () => {
  const fake = attestation(resolveProviders({}).providers, {});
  expect(await fake.check({ platform: 'ios', token: 'fake:c' }, 'c', null)).toEqual({});
  expect(await fake.check({ platform: 'ios', token: 'fake:c' }, 'd', null)).toBeNull();
});
