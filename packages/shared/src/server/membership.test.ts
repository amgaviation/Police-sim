import { expect, test } from 'vitest';
import { revenueCat } from './membership.ts';
import { sign } from './signature.ts';

const env = { REVENUECAT_SECRET_KEY: 'k', REVENUECAT_WEBHOOK_SECRET: 's' };
const member = '00000000-0000-4000-8000-00000000000a';
const other = '00000000-0000-4000-8000-00000000000b';
const answers = (subscriber: unknown, status = 200) =>
  revenueCat(env, () => Promise.resolve(Response.json({ subscriber }, { status })));

test('reads who a message is about, and only from a signed one', async () => {
  const body = JSON.stringify({
    event: {
      id: 'e1',
      type: 'TRANSFER',
      transferred_from: [member],
      transferred_to: [other, '$RCAnonymousID:x'],
    },
  });
  const signed = await sign(body, 's', Math.floor(Date.now() / 1000));
  const pro = answers({});
  expect(await pro.verify(body, new Headers({ 'x-revenuecat-webhook-signature': signed }))).toEqual(
    {
      id: 'e1',
      type: 'TRANSFER',
      members: [member, other],
    },
  );
  expect(await pro.verify(body, new Headers())).toBeNull();
});

test('reads the end date, with any days of grace', async () => {
  const subscriptions = { pro_monthly: { store: 'app_store', unsubscribe_detected_at: null } };
  const pro = {
    product_identifier: 'pro_monthly',
    expires_date: '2027-01-01T00:00:00Z',
    grace_period_expires_date: null,
  };
  expect(await answers({ entitlements: { pro }, subscriptions }).read(member)).toEqual({
    until: '2027-01-01T00:00:00.000Z',
    store: 'app_store',
    renews: true,
  });
  const late = { ...pro, grace_period_expires_date: '2027-01-08T00:00:00Z' };
  expect((await answers({ entitlements: { pro: late }, subscriptions }).read(member))?.until).toBe(
    '2027-01-08T00:00:00.000Z',
  );
});

test('no entitlement is no membership, and an error is not an answer', async () => {
  expect(await answers({ entitlements: {} }).read(member)).toBeNull();
  await expect(answers({}, 500).read(member)).rejects.toThrow('500');
});

test('erasing someone who is already gone is fine, and a failure is not hidden', async () => {
  await answers({}, 200).erase(member);
  await answers({}, 404).erase(member);
  await expect(answers({}, 500).erase(member)).rejects.toThrow('500');
});
