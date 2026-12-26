import { describe, expect, test } from 'vitest';
import { form, readNotice, stripe } from './stripe.ts';
import type { MoneyOp } from './types.ts';

const env = { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRETS: 'a,b' };
const op = (more: Partial<MoneyOp>): MoneyOp => ({
  id: 'op1',
  kind: 'authorize',
  again: false,
  cents: 4000,
  ref: null,
  payment: 'p1',
  group: 'p1',
  customer: 'cus_1',
  method: 'pm_1',
  account: null,
  ...more,
});

/** Answers requests in order, and keeps what was asked. */
function provider(...answers: ([number, unknown] | 'lost')[]) {
  const asked: { method: string; path: string; body: URLSearchParams; headers: Headers }[] = [];
  const pay = stripe(env, (url, init) => {
    asked.push({
      method: init?.method ?? '',
      path: (url as string).replace('https://api.stripe.com', ''),
      body: new URLSearchParams(init?.body as URLSearchParams | undefined),
      headers: new Headers(init?.headers),
    });
    const answer = answers.shift();
    if (!answer) throw new Error('Asked too often');
    if (answer === 'lost') return Promise.reject(new Error('connection reset'));
    return Promise.resolve(Response.json(answer[1], { status: answer[0] }));
  });
  return { pay, asked };
}
const held = {
  id: 'pi_1',
  status: 'requires_capture',
  amount: 4000,
  metadata: { op: 'op1' },
  latest_charge: {
    id: 'ch_1',
    payment_method_details: { card: { capture_before: 1_790_000_000 } },
  },
};
const paid = {
  id: 'pi_1',
  status: 'succeeded',
  latest_charge: { id: 'ch_1', balance_transaction: { id: 'txn_1', fee: 146 } },
};
const refusal = (error: object) => [402, { error }] as [number, unknown];

test('nested fields use brackets', () => {
  expect(form({ a: { b: true }, c: ['x'], d: null }).toString()).toBe('a%5Bb%5D=true&c%5B0%5D=x');
});

test('a live key works only in production', () => {
  const live = { ...env, STRIPE_SECRET_KEY: 'sk' + '_live_x' };
  expect(() => stripe(live)).toThrow('only in production');
  expect(() => stripe({ ...live, APP_ENV: 'production' })).not.toThrow();
});

describe('holding a card', () => {
  test('asks once, off session, and reads the real deadline', async () => {
    const { pay, asked } = provider([200, held]);
    expect(await pay.perform(op({}))).toEqual({
      done: { intent: 'pi_1', capture_before: '2026-09-21T14:13:20.000Z' },
    });
    const [sent] = asked;
    expect(sent?.headers.get('idempotency-key')).toBe('op1');
    expect(Object.fromEntries(sent?.body ?? [])).toMatchObject({
      amount: '4000',
      off_session: 'true',
      confirm: 'true',
      capture_method: 'manual',
      'metadata[op]': 'op1',
    });
  });
  test.each([
    [{ code: 'card_declined', decline_code: 'insufficient_funds' }, 'funds'],
    [{ code: 'card_declined', decline_code: 'generic_decline' }, 'declined'],
    [{ code: 'expired_card' }, 'expired'],
    [{ code: 'authentication_required' }, 'authenticate'],
  ])('%o is %s', async (error, refused) => {
    const { pay } = provider(refusal({ ...error, payment_intent: { id: 'pi_1' } }));
    expect(await pay.perform(op({}))).toEqual({ refused, intent: 'pi_1' });
  });
  test('no answer is not a refusal, and the next try looks before it asks', async () => {
    const lost = provider('lost');
    expect(await lost.pay.perform(op({}))).toHaveProperty('again');
    const { pay, asked } = provider([200, { data: [{ metadata: { op: 'other' } }, held] }]);
    expect(await pay.perform(op({ again: true }))).toHaveProperty('done.intent', 'pi_1');
    expect(asked.map((a) => a.method)).toEqual(['GET']);
  });
  test('a fault of ours is not the customer’s', async () => {
    for (const status of [400, 401, 429, 500]) {
      const { pay } = provider([status, { error: { code: 'x' } }]);
      expect(await pay.perform(op({}))).toHaveProperty('again');
    }
  });
});

test('a card that is gone is for the customer to replace', async () => {
  const { pay } = provider([400, { error: { type: 'x', param: 'payment_method' } }]);
  expect(await pay.perform(op({}))).toEqual({ refused: 'card_gone' });
});

describe('taking the payment', () => {
  const capture = op({ kind: 'capture', ref: 'pi_1', cents: 3000 });
  test('takes the amount asked and reports the cost', async () => {
    const { pay, asked } = provider([200, paid]);
    expect(await pay.perform(capture)).toEqual({
      done: { charge: 'ch_1', cost: 146, entry: 'txn_1' },
    });
    expect(asked[0]?.body.get('amount_to_capture')).toBe('3000');
  });
  test('a retry sees that it already happened', async () => {
    const { pay, asked } = provider([200, paid]);
    expect(await pay.perform({ ...capture, again: true })).toHaveProperty('done.charge', 'ch_1');
    expect(asked[0]?.method).toBe('GET');
  });
  test('a hold that ran out is gone', async () => {
    const { pay } = provider([400, { error: {} }], [200, { status: 'canceled' }]);
    expect(await pay.perform(capture)).toEqual({ refused: 'gone' });
  });
  test('waits for the balance line', async () => {
    const { pay } = provider([
      200,
      { ...paid, latest_charge: { id: 'ch_1', balance_transaction: null } },
    ]);
    expect(await pay.perform(capture)).toHaveProperty('again');
  });
});

test('a transfer comes from the customer’s own charge', async () => {
  const { pay, asked } = provider([200, { id: 'tr_1', balance_transaction: 'txn_2' }]);
  expect(await pay.perform(op({ kind: 'transfer', ref: 'ch_1', account: 'acct_1' }))).toEqual({
    done: { transfer: 'tr_1', entry: 'txn_2' },
  });
  expect(asked[0]?.body.get('source_transaction')).toBe('ch_1');
});

test('a reversal the worker cannot cover is refused, not repeated', async () => {
  const { pay } = provider([400, { error: { code: 'balance_insufficient' } }]);
  expect(await pay.perform(op({ kind: 'reverse', ref: 'tr_1' }))).toEqual({
    refused: 'balance_insufficient',
  });
});

test('a card setup for someone else is not accepted', async () => {
  const setup = {
    customer: 'cus_2',
    status: 'succeeded',
    payment_method: { id: 'pm_1', card: { last4: '4242' } },
  };
  expect(await provider([200, setup]).pay.finishCard('seti_1', 'cus_1')).toBeNull();
  expect(await provider([200, setup]).pay.finishCard('seti_1', 'cus_2')).toMatchObject({
    last4: '4242',
  });
});

test('an early dispute warning moves no money', async () => {
  expect(
    await provider([
      200,
      { status: 'warning_needs_response', balance_transactions: [] },
    ]).pay.readDispute('dp_1'),
  ).toBeNull();
  const taken = { id: 'txn_1', amount: -4000, fee: 1500 };
  const lines = {
    charge: 'ch_1',
    balance_transactions: [taken, { id: 'txn_2', amount: 4000, fee: 0 }],
  };
  expect(await provider([200, { ...lines, status: 'won' }]).pay.readDispute('dp_1')).toEqual({
    charge: 'ch_1',
    cents: 4000,
    cost: 1500,
    state: 'won',
    taken: 'txn_1',
    returned: 'txn_2',
  });
});

test('the balance history reads every page', async () => {
  const line = (id: string, type: string) => ({ id, type, net: -5, created: 1_790_000_000 });
  const { pay, asked } = provider(
    [200, { data: [line('txn_1', 'payout')], has_more: true }],
    [200, { data: [line('txn_2', 'stripe_fee')], has_more: false }],
  );
  const lines = await pay.history(new Date(0), new Date());
  expect(lines.map((l) => l.kind)).toEqual(['payout', 'provider_charge']);
  expect(asked[1]?.path).toContain('starting_after=txn_1');
});

test('reads what a message is about, in both of Stripe’s forms', () => {
  const v1 = {
    id: 'evt_1',
    type: 'payout.paid',
    account: 'acct_1',
    data: { object: { id: 'po_1' } },
  };
  expect(readNotice(v1)).toMatchObject({ about: 'payout', ref: 'po_1', account: 'acct_1' });
  const v2 = {
    id: 'evt_2',
    type: 'v2.core.account[configuration.recipient].capability_status_updated',
    related_object: { id: 'acct_2' },
  };
  expect(readNotice(v2)).toMatchObject({ about: 'account', ref: 'acct_2' });
  const person = {
    id: 'evt_4',
    type: 'v2.core.account_person.updated',
    related_object: { id: 'person_1' },
  };
  expect(readNotice({ ...person, data: { account_id: 'acct_2' } })).toMatchObject({
    about: 'account',
    ref: 'acct_2',
  });
  expect(readNotice(person)).toMatchObject({ about: null });
  expect(
    readNotice({ id: 'evt_3', type: 'product.created', data: { object: { id: 'x' } } }),
  ).toMatchObject({ about: null });
});

test('payouts pause and start again on the worker’s own account', async () => {
  const { pay, asked } = provider([200, {}], [200, {}], [400, { error: { code: 'x' } }]);
  expect(await pay.perform(op({ kind: 'pause_payouts', ref: 'acct_1' }))).toEqual({ done: {} });
  expect(await pay.perform(op({ kind: 'resume_payouts', ref: 'acct_1' }))).toEqual({ done: {} });
  expect(await pay.perform(op({ kind: 'pause_payouts', ref: 'acct_1' }))).toHaveProperty('again');
  expect(asked[0]?.path).toBe('/v1/balance_settings');
  expect(asked[0]?.headers.get('stripe-account')).toBe('acct_1');
  expect(asked.map((a) => a.body.get('payments[payouts][schedule][interval]'))).toEqual([
    'manual',
    'daily',
    'manual',
  ]);
});

test('a customer is erased once, and a real failure is not hidden', async () => {
  const { pay, asked } = provider([200, {}], [404, {}], [500, {}]);
  await pay.eraseCustomer('cus_1');
  await pay.eraseCustomer('cus_1');
  await expect(pay.eraseCustomer('cus_1')).rejects.toThrow('500');
  expect(asked[0]).toMatchObject({ method: 'DELETE', path: '/v1/customers/cus_1' });
});
