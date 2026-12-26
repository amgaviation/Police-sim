import { describe, expect, it } from 'vitest';
import { checkr, fakeChecker, isAdult, judge, stripeIdentity } from './checks.ts';
import { hmac, sign } from './signature.ts';

/** Answers requests in order and remembers them. */
function provider(...answers: (object | [number, object])[]) {
  const seen: { url: string; init: RequestInit }[] = [];
  const send = ((url: string, init: RequestInit) => {
    seen.push({ url, init });
    const next = answers.shift() ?? {};
    const [status, body]: [number, object] = Array.isArray(next)
      ? (next as [number, object])
      : [200, next];
    return Promise.resolve(Response.json(body, { status }));
  }) as unknown as typeof fetch;
  return { seen, send };
}
const who = { id: 'member-1', email: 'a@example.com', state: 'MI' };
const stripeEnv = { STRIPE_IDENTITY_KEY: 'rk_test_1', STRIPE_IDENTITY_WEBHOOK_SECRETS: 'one, two' };
const checkrEnv = { CHECKR_API_KEY: 'k', CHECKR_PACKAGE: 'basic', PRIVACY_EMAIL: 'p@example.com' };

describe('age', () => {
  const on = (day: string) => new Date(`${day}T12:00:00Z`);
  it('counts from the 18th birthday', () => {
    expect(isAdult({ year: 2008, month: 6, day: 2 }, on('2026-06-01'))).toBe(false);
    expect(isAdult({ year: 2008, month: 6, day: 2 }, on('2026-06-02'))).toBe(true);
    expect(isAdult({}, on('2026-06-02'))).toBeUndefined();
  });
});

describe('Stripe Identity', () => {
  it('asks for a live photo ID and a matching face, once a minute', async () => {
    const { seen, send } = provider({ id: 'vs_1', url: 'https://verify.stripe.com/x' });
    const made = await stripeIdentity(stripeEnv, send).start(who, 'https://x.test/checked');
    expect(made).toEqual({ ref: 'vs_1', person: null, url: 'https://verify.stripe.com/x' });
    const body = seen[0]?.init.body as URLSearchParams;
    expect(body.get('options[document][require_matching_selfie]')).toBe('true');
    expect(body.get('options[document][require_live_capture]')).toBe('true');
    expect(body.get('options[document][allowed_types][0]')).toBe('driving_license');
    expect(new Headers(seen[0]?.init.headers).get('idempotency-key')).toMatch(
      /^identity:member-1:/,
    );
    expect(body.toString()).not.toContain('example.com');
  });
  it.each<[object, object]>([
    [
      {
        status: 'verified',
        verified_outputs: {
          first_name: 'JOSÉ ALLEN',
          last_name: 'B',
          dob: { year: 1990, month: 2, day: 3 },
        },
      },
      { state: 'passed', adult: true, person: 'JOSE B|1990-2-3' },
    ],
    // Too late to read the birthday, so a person decides.
    [{ status: 'verified', verified_outputs: { first_name: 'A' } }, { state: 'passed' }],
    [{ status: 'processing' }, { state: 'pending' }],
    [{ status: 'requires_input' }, { state: 'pending', problem: 'needs_you' }],
    [{ status: 'canceled' }, { state: 'failed', problem: 'stopped' }],
    ...(
      [
        ['selfie_face_mismatch', 'selfie'],
        ['selfie_document_missing_photo', 'document'],
        ['document_unverified_other', 'document'],
        ['document_expired', 'document_expired'],
        ['consent_declined', 'declined'],
        ['under_supported_age', 'under_18'],
      ] as const
    ).map(([code, problem]): [object, object] => [
      { status: 'requires_input', last_error: { code } },
      { state: 'failed', problem },
    ]),
  ])('reads %j', async (answer, outcome) => {
    const { send } = provider(answer);
    expect(await stripeIdentity(stripeEnv, send).read('vs_1', null)).toEqual(outcome);
  });
  it('checks who sent a message', async () => {
    const identity = stripeIdentity(stripeEnv);
    const body = JSON.stringify({ id: 'evt', type: 't', data: { object: { id: 'vs_1' } } });
    const now = Math.floor(Date.now() / 1000);
    const from = async (secret: string) =>
      identity.verify(body, new Headers({ 'stripe-signature': await sign(body, secret, now) }));
    expect(await from('two')).toEqual({ id: 'evt', type: 't', refs: ['vs_1'] });
    expect(await from('three')).toBeNull();
  });
  it('refuses a live key outside production', () => {
    expect(() => stripeIdentity({ ...stripeEnv, STRIPE_IDENTITY_KEY: 'rk_live_1' })).toThrow();
  });
});

describe('Checkr', () => {
  it('invites someone to its own pages', async () => {
    const { seen, send } = provider(
      { id: 'cand' },
      { id: 'inv', invitation_url: 'https://apply.checkr.com/x' },
    );
    const made = await checkr(checkrEnv, send).start(who, '');
    expect(made).toEqual({ ref: 'inv', person: 'cand', url: 'https://apply.checkr.com/x' });
    expect(seen.map((s) => s.url)).toEqual([
      'https://api.checkr-staging.com/v1/candidates',
      'https://api.checkr-staging.com/v1/invitations',
    ]);
    expect(JSON.parse(seen[1]?.init.body as string)).toEqual({
      candidate_id: 'cand',
      package: 'basic',
      work_locations: [{ country: 'US', state: 'MI' }],
    });
  });
  it('goes from the invitation to the report', async () => {
    const { seen, send } = provider(
      { status: 'completed', report_id: 'rep' },
      { status: 'complete', result: 'clear', adjudication: null, candidate_id: 'cand' },
      { first_name: 'A', middle_name: 'M', last_name: 'B', dob: '1990-02-03' },
    );
    expect(await checkr(checkrEnv, send).read('inv', null)).toEqual({
      state: 'passed',
      report: 'rep',
      person: 'A B|1990-2-3',
    });
    expect(seen[2]?.url).toBe('https://api.checkr-staging.com/v1/candidates/cand');
  });
  it('says nothing about who when the candidate is not filled in', async () => {
    const { send } = provider({ status: 'complete', result: 'clear', candidate_id: 'cand' }, {});
    expect(await checkr(checkrEnv, send).read('inv', 'rep')).toEqual({
      state: 'passed',
      report: 'rep',
    });
  });
  it('does not open the candidate of a report that is not clear', async () => {
    const { seen, send } = provider({ status: 'complete', result: 'consider', candidate_id: 'c' });
    expect(await checkr(checkrEnv, send).read('inv', 'rep')).toMatchObject({ state: 'review' });
    expect(seen).toHaveLength(1);
  });
  it.each([
    [{ status: 'complete', result: 'consider' }, 'review', 'review'],
    [{ status: 'consider' }, 'review', 'review'],
    [{ status: 'complete', result: 'clear', includes_canceled: true }, 'review', 'review'],
    [{ status: 'complete', result: 'consider', adjudication: 'engaged' }, 'passed', undefined],
    [{ status: 'complete', adjudication: 'pre_adverse_action' }, 'review', 'pre_adverse'],
    [{ status: 'complete', adjudication: 'post_adverse_action' }, 'failed', 'adverse'],
    [{ status: 'dispute', adjudication: 'post_adverse_action' }, 'review', 'disputed'],
    [{ status: 'pending' }, 'pending', undefined],
    [{ status: 'canceled' }, 'failed', 'stopped'],
    [{}, 'review', 'review'],
  ])('reads %j', (report, state, problem) => {
    expect(judge(report)).toEqual({ state, ...(problem ? { problem } : {}) });
  });
  it('checks who sent a message', async () => {
    const provider = checkr(checkrEnv);
    const body = JSON.stringify({
      id: 'e',
      type: 'report.completed',
      data: { object: { id: 'rep', candidate_id: 'cand' } },
    });
    const good = new Headers({ 'x-checkr-signature': await hmac('k', body) });
    expect((await provider.verify(body, good))?.refs).toEqual(['rep', 'cand']);
    expect(await provider.verify(`${body} `, good)).toBeNull();
    expect(await provider.verify(body, new Headers())).toBeNull();
  });
});

it('the stand-in waits until someone picks an answer', async () => {
  const records: Record<string, unknown>[] = [];
  const fake = fakeChecker('identity', {
    put: (id, _, data) => Promise.resolve(void records.push({ id, ...data })),
    list: (_, id) => Promise.resolve(records.filter((r) => r['id'] === id)),
  });
  const { ref } = await fake.start(who, '');
  expect(await fake.read(ref, null)).toEqual({ state: 'pending', problem: 'needs_you' });
  records.push({ id: ref, outcome: 'under_18' });
  expect(await fake.read(ref, null)).toMatchObject({ state: 'passed', adult: false });
});
