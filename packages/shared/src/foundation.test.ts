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
} from './index.ts';

const realProviders = Object.fromEntries(
  PROVIDER_NAMES.map((name) => [`PROVIDER_${name.toUpperCase()}`, PROVIDERS[name][1]]),
);

describe('identity', () => {
  it('uses the agreed placeholder bundle ID', () => {
    expect(identity.bundleId).toBe('com.example.illdoit');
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
  it('reaches every state, and ends only where intended', () => {
    const reached = new Set<string>(Object.values(JOB_TRANSITIONS).map((t) => t.to));
    expect(JOB_STATES.filter((s) => s !== 'draft' && !reached.has(s))).toEqual([]);
    expect(JOB_STATES.filter(isTerminal)).toEqual(['completed', 'cancelled', 'expired']);
  });
});
