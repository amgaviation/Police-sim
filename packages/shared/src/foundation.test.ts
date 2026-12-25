import { describe, expect, it } from 'vitest';
import {
  JOB_STATES,
  JOB_TRANSITIONS,
  PROVIDERS,
  PROVIDER_NAMES,
  ProviderConfigError,
  applyRate,
  availableActions,
  cents,
  identity,
  isTerminal,
  nextState,
  priceJob,
  resolveProviders,
  resolveReleaseConfig,
  resolveStoreKeys,
} from './index.ts';

const realProviders = Object.fromEntries(
  PROVIDER_NAMES.map((name) => [`PROVIDER_${name.toUpperCase()}`, PROVIDERS[name][1]]),
);

describe('identity', () => {
  it('is complete and well formed', () => {
    expect(identity.name).toBeTruthy();
    expect(identity.slug).toMatch(/^[a-z0-9-]+$/);
    expect(identity.scheme).toMatch(/^[a-z][a-z0-9+.-]*$/);
    expect(identity.bundleId).toMatch(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/);
    expect(identity.domain).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
  });
});

describe('providers', () => {
  it('defaults every service to its fake outside production', () => {
    const { appEnv, providers } = resolveProviders({});
    expect(appEnv).toBe('development');
    expect(new Set(Object.values(providers))).toEqual(new Set(['fake']));
  });
  it('accepts production when every provider is real', () => {
    expect(resolveProviders({ APP_ENV: 'production', ...realProviders }).appEnv).toBe('production');
  });
  it.each(PROVIDER_NAMES)('rejects production when %s is fake or missing', (name) => {
    const variable = `PROVIDER_${name.toUpperCase()}`;
    const base = { APP_ENV: 'production', ...realProviders };
    expect(() => resolveProviders({ ...base, [variable]: 'fake' })).toThrow(ProviderConfigError);
    expect(() => resolveProviders({ ...base, [variable]: undefined })).toThrow(variable);
  });
  it('rejects unknown providers and environments', () => {
    expect(() => resolveProviders({ PROVIDER_SMS: 'pigeon' })).toThrow('PROVIDER_SMS');
    expect(() => resolveProviders({ APP_ENV: 'prod' })).toThrow('APP_ENV');
  });
});

describe('release gate', () => {
  const real = { ...identity, bundleId: 'com.acme.app', domain: 'acme.com' };
  const production = { APP_ENV: 'production', ...realProviders };

  it.each([{ NODE_ENV: 'production' }, { EAS_BUILD: 'true' }, { VERCEL: '1' }])(
    'refuses a release build with no APP_ENV: %o',
    (env) => {
      expect(() => resolveReleaseConfig(env, real)).toThrow('must set APP_ENV');
      expect(() => resolveReleaseConfig({ ...env, APP_ENV: '' }, real)).toThrow('must set APP_ENV');
    },
  );
  it.each([{ VERCEL_ENV: 'production' }, { EAS_BUILD_PROFILE: 'production' }])(
    'refuses a production target built as preview: %o',
    (env) => {
      expect(() => resolveReleaseConfig({ ...env, APP_ENV: 'preview' }, real)).toThrow(
        'APP_ENV=production',
      );
    },
  );
  it('refuses placeholder identity only in production', () => {
    for (const fake of [
      { ...real, bundleId: 'com.example.thing' },
      { ...real, domain: 'thing.example' },
      { ...real, domain: 'example.com' },
    ]) {
      expect(() => resolveReleaseConfig(production, fake)).toThrow('real bundle ID');
      expect(resolveReleaseConfig({ APP_ENV: 'preview' }, fake).appEnv).toBe('preview');
    }
    expect(resolveReleaseConfig(production, real).appEnv).toBe('production');
  });
  it('needs nothing for local development', () => {
    expect(resolveReleaseConfig({}).appEnv).toBe('development');
  });
});

describe('store keys', () => {
  const env = { PROVIDER_PAYMENTS: 'stripe', PROVIDER_MEMBERSHIP: 'revenuecat' };
  const keys = {
    ...env,
    STRIPE_PUBLISHABLE_KEY: 'pk_test_x',
    REVENUECAT_IOS_KEY: 'appl_x',
    REVENUECAT_ANDROID_KEY: 'goog_x',
  };
  it('needs none for fakes, and all of them otherwise', () => {
    expect(resolveStoreKeys({}, resolveProviders({}))).toEqual({
      stripe: null,
      revenuecat: null,
      attestation: null,
      push: null,
      maps: null,
    });
    expect(resolveStoreKeys(keys, resolveProviders(keys)).stripe?.key).toBe('pk_test_x');
    expect(() => resolveStoreKeys(env, resolveProviders(env))).toThrow('STRIPE_PUBLISHABLE_KEY');
  });
  it('never takes a secret key, or a live key outside production', () => {
    for (const bad of ['sk' + '_test_x', 'pk' + '_live_x']) {
      const wrong = { ...keys, STRIPE_PUBLISHABLE_KEY: bad };
      expect(() => resolveStoreKeys(wrong, resolveProviders(wrong))).toThrow('wrong kind');
    }
  });
});

describe('money', () => {
  it('rejects fractional and unsafe cents', () => {
    expect(() => cents(1.5)).toThrow(RangeError);
    expect(() => cents(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
  });
  it('rounds half a cent up', () => {
    expect(applyRate(cents(10), 1500)).toBe(2);
    expect(applyRate(cents(9), 1500)).toBe(1);
  });
  it('splits standard and Pro jobs', () => {
    const fee = { customerFeeCents: cents(0) };
    expect(priceJob(cents(8000), { ...fee, commissionBps: 1500 }).workerCents).toBe(6800);
    expect(priceJob(cents(8000), { ...fee, commissionBps: 800 }).workerCents).toBe(7360);
  });
  it('never creates or loses a cent', () => {
    for (let job = 1; job <= 5000; job += 1) {
      const p = priceJob(cents(job), { commissionBps: 1500, customerFeeCents: cents(37) });
      expect(p.workerCents + p.commissionCents + p.customerFeeCents).toBe(p.totalCents);
    }
  });
});

describe('job state machine', () => {
  it('walks from draft to completed', () => {
    let state = nextState('draft', 'publish', 'customer');
    const steps = [
      ['accept_offer', 'customer'],
      ['head_out', 'worker'],
      ['start_arrived', 'worker'],
      ['submit', 'worker'],
      ['approve', 'customer'],
    ] as const;
    for (const [action, actor] of steps) {
      expect(state).not.toBeNull();
      if (state) state = nextState(state, action, actor);
    }
    expect(state).toBe('completed');
  });
  it('stops a worker approving their own job', () => {
    expect(nextState('submitted', 'approve', 'worker')).toBeNull();
    expect(availableActions('submitted', 'worker')).toEqual(['dispute_submitted']);
  });
  it('lets only an admin settle a dispute', () => {
    for (const actor of ['customer', 'worker', 'system'] as const) {
      expect(availableActions('disputed', actor)).toEqual([]);
    }
  });
  it('never strands a live job: the system or an admin can always move it on', () => {
    for (const state of JOB_STATES.filter((s) => s !== 'draft' && !isTerminal(s))) {
      expect(availableActions(state, 'admin'), state).not.toEqual([]);
    }
    for (const state of ['open', 'booked', 'en_route', 'in_progress', 'submitted'] as const) {
      expect(availableActions(state, 'system'), state).not.toEqual([]);
    }
  });
  it('keeps a held job away from workers and stops customers releasing it', () => {
    expect(availableActions('held', 'worker')).toEqual([]);
    expect(availableActions('held', 'customer')).toEqual(['withdraw_held']);
  });
  it('reaches every state, and ends only where intended', () => {
    const reached = new Set<string>(Object.values(JOB_TRANSITIONS).map((t) => t.to));
    expect(JOB_STATES.filter((s) => s !== 'draft' && !reached.has(s))).toEqual([]);
    expect(JOB_STATES.filter(isTerminal)).toEqual(['cancelled', 'expired']);
  });
});
