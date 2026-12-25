/**
 * Follows the money over HTTP, with the stand-in for the payment provider: post to payout, direct booking, an extra,
 * cancelling, a dispute with a refund, cards that fail, messages from the providers, and Pro.
 * Needs a running backend: pnpm db:start
 */
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { FAKE_WEBHOOK_KEY } from '../packages/shared/src/server/payments/fake.ts';
import { sign } from '../packages/shared/src/server/signature.ts';
import {
  addCard,
  api,
  call,
  held,
  join,
  message,
  pass,
  retire,
  rpc,
  sql,
  until,
  vouchFor,
  wallet,
  works,
  type Json,
} from './local.ts';

// Many people sign up here at once, from one address.
sql("delete from private.rate_counts where bucket like 'email:%'");
const run = Date.now().toString(36);
const names = ['ana', 'bo', 'cy', 'dee', 'eli', 'fay', 'gus', 'hal', 'staff'];
const people = await Promise.all(names.map((name) => join(`${name}-${run}@example.com`)));
const [ana, bo, cy, dee, eli, fay, gus, hal, staff] = people as [
  (typeof people)[0],
  (typeof people)[0],
  (typeof people)[0],
  (typeof people)[0],
  (typeof people)[0],
  (typeof people)[0],
  (typeof people)[0],
  (typeof people)[0],
  (typeof people)[0],
];
type Person = typeof ana;
const [customers, workers] = [
  [ana, cy, eli, gus],
  [bo, dee, fay, hal],
];
vouchFor(people, workers);
const service = sql(
  "select id from services where tier = 1 and trade is null and 'fixed' = any (pricing) order by id limit 1",
);
for (const worker of workers) {
  for (const [table, body] of [
    ['worker_profiles', { state: 'MI', zip: '48220' }],
    [
      'worker_services',
      { service_id: service, pricing: 'fixed', rate_cents: 5000, minutes: 60, instant_book: true },
    ],
  ] as const) {
    assert.equal((await call(`/rest/v1/${table}`, { token: worker.token, body })).status, 201);
  }
  await works(worker, 'go_live', {});
}
sql(`insert into worker_hours (worker_id, weekday, starts, ends)
  select user_id, d, '00:00', '23:59' from worker_profiles, generate_series(0, 6) d where user_id in (${workers.map((w) => `'${w.id}'`).join()})`);

const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
const homes = new Map(customers.map((who) => [who, randomUUID()]));
for (const [who, id] of homes) {
  sql(
    `insert into addresses (id, user_id, label, line1, city, state, zip) values ('${id}', '${who.id}', 'Home', '1 Test St', 'Ferndale', 'MI', '48220')`,
  );
}
/** Books a worker straight away, without a posting. */
async function book(customer: Person, worker: Person, ahead = 1): Promise<string> {
  const job = randomUUID();
  await works(customer, 'book_worker', {
    new_id: job,
    worker: worker.id,
    service,
    details: '',
    answers: {},
    address: homes.get(customer),
    access_notes: null,
    start: hours(ahead),
    job_hours: null,
    seen_total: 5000,
  });
  return job;
}
const state = (job: string, kind = 'work') =>
  `select string_agg(state, ',' order by created_at) from payments where job_id = '${job}' and kind = '${kind}'`;
async function finish(worker: Person, job: string) {
  await works(worker, 'start_job', { job });
  await works(worker, 'submit_job', { job });
}
async function openPayouts(worker: Person) {
  await wallet(worker, { do: 'open_payouts' });
  await wallet(worker, { do: 'check_payouts' });
}
/** New workers wait three days for their money. This is three days later. */
async function daysLater(job: string) {
  sql(
    `update earnings set available_at = now() where job_id = '${job}'; select private.advance_money()`,
  );
  await until(
    'The worker is not paid',
    `select string_agg(distinct state, ',') from earnings where job_id = '${job}'`,
    'sent',
  );
}

async function postToPayout() {
  const job = randomUUID();
  const offer = randomUUID();
  const post = {
    new_id: job,
    service,
    title: '',
    details: '',
    answers: {},
    address: homes.get(ana),
    access_notes: null,
    earliest: hours(0.5),
    latest: hours(5),
    pricing: 'fixed',
    price: 4000,
    job_hours: null,
  };
  await works(ana, 'post_job', post);
  await works(bo, 'make_offer', {
    new_id: offer,
    job,
    price: 4500,
    job_hours: null,
    start: hours(1),
    minutes: 60,
    message: '',
  });
  const early = await rpc(ana, 'accept_offer', { offer, seen_total: 4500 });
  assert.equal(message(early.body), 'card_required');
  await addCard(ana);
  await works(ana, 'accept_offer', { offer, seen_total: 4500 });
  await held(job);
  await finish(bo, job);
  await until('The payment is not taken', state(job), 'captured');
  await Promise.all([rpc(ana, 'approve_job', { job }), rpc(ana, 'approve_job', { job })]);
  const signedOut = await call('/functions/v1/wallet', { body: { do: 'open_payouts' } });
  assert.equal(signedOut.status, 401);
  await openPayouts(bo);
  await until(
    'The worker has not earned it',
    `select net_cents::text from earnings where job_id = '${job}'`,
    '3825',
  );
  await daysLater(job);
  await works(ana, 'tip_job', { new_id: randomUUID(), job, cents: 700 });
  await until(
    'The tip is not recorded',
    `select net_cents || state from earnings where job_id = '${job}' and kind = 'tip'`,
    '700waiting',
  );
  await daysLater(job);
  pass('post, offer, book, work, approve, pay out, and tip');
}

async function directBooking() {
  await addCard(cy);
  const job = await book(cy, dee);
  await held(job);
  await works(dee, 'start_job', { job });
  const extra = randomUUID();
  await works(dee, 'ask_for_more', {
    new_id: extra,
    job,
    title: 'Haul it away',
    reason: '',
    cents: 2000,
  });
  await Promise.all(
    [1, 2].map(() => works(cy, 'answer_extra', { extra, approve: true, seen_total: 2000 })),
  );
  await until('The extra is not held', state(job), 'authorized,authorized');
  await works(dee, 'submit_job', { job });
  await until('The extra is not taken', state(job), 'captured,captured');
  await works(cy, 'approve_job', { job });
  await until(
    'The worker has not earned it',
    `select sum(net_cents)::text from earnings where job_id = '${job}'`,
    '5950',
  );
  pass('a direct booking with an approved extra');

  const other = await book(cy, dee, 6);
  await works(cy, 'cancel_job', { job: other, reason: 'changed_mind' });
  await until('The hold is not let go', state(other), 'cancelled');
  pass('cancelling lets the card go');
}

/** The six digits an authenticator app shows. */
function totp(secret: string): string {
  const bits = Array.from(secret)
    .map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0'))
    .join('');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac('sha1', key).update(count).digest();
  const at = (hash.at(-1) ?? 0) & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
async function secondFactor(who: Person): Promise<Person> {
  const { token } = who;
  await works(who, 'allow_contact_change', {});
  const factor = (
    await call('/auth/v1/factors', { token, body: { factor_type: 'totp', friendly_name: 'test' } })
  ).body;
  const id = factor['id'] as string;
  const challenge = (await call(`/auth/v1/factors/${id}/challenge`, { token, body: {} })).body[
    'id'
  ];
  const code = totp((factor['totp'] as { secret: string }).secret);
  const { body } = await call(`/auth/v1/factors/${id}/verify`, {
    token,
    body: { challenge_id: challenge, code },
  });
  assert(body['access_token'], JSON.stringify(body));
  return { ...who, token: body['access_token'] as string };
}

async function disputeWithRefund() {
  await addCard(eli);
  const job = await book(eli, fay);
  await held(job);
  await finish(fay, job);
  await until('The payment is not taken', state(job), 'captured');
  await works(eli, 'approve_job', { job });
  await openPayouts(fay);
  await daysLater(job);
  await works(eli, 'dispute_job', { job, note: 'Half of it was not done' });
  sql(`insert into private.staff (user_id, role) values ('${staff.id}', 'support')`);
  const decision = { job, back: 2000, note: 'The photos agree with the customer' };
  assert.equal((await rpc(staff, 'decide_dispute', decision)).status, 403);
  await works(await secondFactor(staff), 'decide_dispute', decision);
  await until(
    'The refund is not sent',
    `select r.state || r.cents from refunds r join payments p on p.id = r.payment_id where p.job_id = '${job}'`,
    'sent2000',
  );
  assert.equal(
    sql(`select sent_cents || ' ' || reversed_cents from earnings where job_id = '${job}'`),
    '4250 1700',
  );
  pass('staff settle a dispute: the customer is refunded and the worker’s share comes back');
}

const notify = async (to: string, header: string, body: Json, key = FAKE_WEBHOOK_KEY) => {
  const text = JSON.stringify(body);
  const response = await fetch(`${api}/functions/v1/hook/${to}`, {
    method: 'POST',
    headers: { [header]: await sign(text, key, Math.floor(Date.now() / 1000)) },
    body: text,
  });
  return response.status;
};

async function badCards() {
  await addCard(gus, 'declined');
  const job = await book(gus, hal);
  await until('The refusal is not recorded', state(job), 'failed');
  assert.equal(message((await rpc(hal, 'start_job', { job })).body), 'payment_not_ready');
  await addCard(gus, 'authenticate');
  await until(
    'The bank is not asked',
    `select problem from payments where job_id = '${job}'`,
    'authenticate',
  );
  const payment = sql(`select id from payments where job_id = '${job}'`);
  const stranger = await call('/functions/v1/wallet', {
    token: ana.token,
    body: { do: 'confirm', payment },
  });
  assert.equal(stranger.status, 409);
  await wallet(gus, { do: 'confirm', payment });
  assert.deepEqual(await wallet(gus, { do: 'confirmed', payment }), { ready: true });
  await held(job);
  pass('a declined card is replaced, and one the bank asks about is confirmed');

  await wallet(hal, { do: 'fake_pro', on: true });
  assert.equal(await works(hal, 'am_pro', {}), true);
  const second = await book(gus, hal, 4);
  assert.equal(sql(`select commission_bps from jobs where id = '${second}'`), '800');
  const ended = { event: { id: `evt_pro_${run}`, type: 'EXPIRATION', app_user_id: hal.id } };
  sql(
    `select fake_put('fake_pro_${hal.id}', 'membership', '{"until": "2020-01-01T00:00:00Z", "renews": false}')`,
  );
  assert.equal(await notify('membership', 'x-revenuecat-webhook-signature', ended, 'wrong'), 400);
  assert.equal(await works(hal, 'am_pro', {}), true);
  assert.equal(await notify('membership', 'x-revenuecat-webhook-signature', ended), 200);
  assert.equal(await works(hal, 'am_pro', {}), false);
  pass('Pro lowers the commission, and ends when the store says so');

  await finish(hal, job);
  await until('The payment is not taken', state(job), 'captured');
  const charge = sql(`select charge_ref from payments where job_id = '${job}'`);
  const dispute = `dp_${run}`;
  sql(
    `select fake_put('${dispute}', 'dispute', '{"charge": "${charge}", "cents": 5000, "state": "open"}')`,
  );
  const opened = {
    id: `evt_dp_${run}`,
    type: 'charge.dispute.created',
    data: { object: { id: dispute } },
  };
  assert.equal(await notify('payments', 'stripe-signature', opened, 'wrong'), 400);
  assert.equal(await notify('payments', 'stripe-signature', opened), 200);
  assert.equal(await notify('payments', 'stripe-signature', opened), 200);
  assert.equal(sql(`select bank_dispute from payments where job_id = '${job}'`), 'open');
  assert.equal(
    sql(`select count(*) from private.bank_disputes where dispute_ref = '${dispute}'`),
    '1',
  );
  pass('a bank dispute is recorded once, and only from a signed message');
}

await Promise.all([postToPayout(), directBooking(), disputeWithRefund(), badCards()]);

const refused = await fetch(`${api}/functions/v1/pay`, {
  method: 'POST',
  headers: { 'x-sender-key': 'wrong' },
});
assert.equal(refused.status, 403);
await until(
  'Something is still waiting',
  "select count(*) from private.money_ops where state = 'waiting'",
  '0',
);
assert.equal(sql('select sum(cents) from private.ledger_entries'), '0');
const differences =
  sql(`select reconcile((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key'), (now() at time zone 'UTC')::date,
  (select jsonb_agg(data || jsonb_build_object('ref', id, 'at', at)) from private.fake_records where kind = 'balance'))`);
assert.equal(
  differences,
  '0',
  sql('select problems from private.reconciliations order by at desc limit 1'),
);
pass('the ledger adds up, and matches the provider line by line');
retire(workers);
