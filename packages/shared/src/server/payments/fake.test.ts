import { expect, test } from 'vitest';
import { fakePayments, type FakeStore } from './fake.ts';
import type { MoneyOp } from './types.ts';

function memory(): FakeStore {
  const rows = new Map<string, { kind: string; data: Record<string, unknown>; at: string }>();
  return {
    put(id, kind, data) {
      rows.set(id, { kind, data, at: rows.get(id)?.at ?? new Date().toISOString() });
      return Promise.resolve();
    },
    list: (kind, id) =>
      Promise.resolve(
        [...rows]
          .filter(([key, row]) => row.kind === kind && (!id || key === id))
          .map(([key, row]) => ({ ...row.data, id: key, at: row.at })),
      ),
  };
}
const op = (more: Partial<MoneyOp>): MoneyOp => ({
  id: 'op1',
  kind: 'authorize',
  again: false,
  cents: 4000,
  ref: null,
  payment: 'p',
  group: 'p',
  customer: 'c',
  method: 'fake_pm_1_works',
  account: null,
  ...more,
});

test('doing the same thing twice does it once', async () => {
  const pay = fakePayments(memory());
  const first = await pay.perform(op({}));
  expect(await pay.perform(op({ again: true }))).toEqual(first);
  const intent = 'fake_pi_op1';
  const taken = await pay.perform(op({ id: 'op2', kind: 'capture', ref: intent, cents: 3000 }));
  expect(
    await pay.perform(op({ id: 'op2', kind: 'capture', ref: intent, cents: 3000, again: true })),
  ).toEqual(taken);
  expect(await pay.history(new Date(0), new Date(Date.now() + 1000))).toMatchObject([
    { cents: 3000 - 117 },
  ]);
});

test('cards fail the way they are named, and one can be confirmed', async () => {
  const pay = fakePayments(memory());
  expect(await pay.perform(op({ method: 'fake_pm_1_funds' }))).toMatchObject({ refused: 'funds' });
  expect(await pay.perform(op({ id: 'op2', method: 'fake_pm_1_authenticate' }))).toMatchObject({
    refused: 'authenticate',
  });
  expect(await pay.finishConfirm('fake_pi_op1')).toEqual({ state: 'other' });
  expect(await pay.finishConfirm('fake_pi_op2')).toMatchObject({
    state: 'authorized',
    cents: 4000,
  });
});

test('a card setup belongs to one customer', async () => {
  const pay = fakePayments(memory());
  const { setup } = await pay.startCard('fake_cus_a');
  expect(await pay.finishCard(setup, 'fake_cus_b')).toBeNull();
  expect(await pay.finishCard(setup, 'fake_cus_a', '__proto__')).toBeNull();
  expect(await pay.finishCard(setup, 'fake_cus_a')).toMatchObject({ last4: '4242' });
});
