/**
 * A repeating job from the first yes to the payout, a visit the weather calls for and calls off again,
 * watching someone arrive, and a job for right now, over HTTP. Needs a running backend: pnpm db:start
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  addCard,
  call,
  forecast,
  held,
  join,
  message,
  pass,
  retire,
  rpc,
  sql,
  until,
  vouchFor,
  works,
  type Json,
} from './local.ts';

const run = Date.now().toString(36);
const zip = '49855';
const [ana, ben, cy] = [
  await join(`ana-plans-${run}@example.com`),
  await join(`ben-plans-${run}@example.com`),
  await join(`cy-plans-${run}@example.com`),
];
vouchFor([ana, ben, cy], [ben, cy]);
const service = sql(
  "select id from services where category_id = 'snow-ice' and tier = 1 and 'fixed' = any (pricing) order by id limit 1",
);
for (const worker of [ben, cy]) {
  for (const [table, body] of [
    ['worker_profiles', { state: 'MI', zip }],
    ['worker_services', { service_id: service, pricing: 'fixed', rate_cents: 5000 }],
  ] as const) {
    const added = await call(`/rest/v1/${table}`, { token: worker.token, body });
    assert.equal(added.status, 201, JSON.stringify(added.body));
  }
  await works(worker, 'go_live', {});
  const saved = { push_token: `token-${worker.id}`, platform: 'ios' };
  await works(worker, 'save_push_token', saved);
}
await addCard(ana);
const address = randomUUID();
sql(
  `insert into addresses (id, user_id, label, line1, city, state, zip) values ('${address}', '${ana.id}', 'Home', '1 Test St', 'Marquette', 'MI', '${zip}')`,
);
const pushes = (who: { id: string }) =>
  sql(
    `select string_agg(subject || ' / ' || body, ' | ' order by id) from private.outbox where recipient = 'token-${who.id}'`,
  );
const plan = (kind: string, terms: Json, worker: string | null, backup = false) => {
  const new_id = randomUUID();
  return works(ana, 'make_plan', {
    new_id,
    service,
    details: 'By the side door',
    answers: {},
    address,
    access_notes: 'Gate code 1234',
    pricing: 'fixed',
    price: 5000,
    job_hours: null,
    first_come: true,
    backup,
    worker,
    kind,
    terms,
    seen_total: 5000,
  }).then(() => new_id);
};
const jobOf = (id: string) =>
  sql(`select id from jobs where plan_id = '${id}' order by created_at desc limit 1`);
const stateOf = (id: string) =>
  sql(`select state from jobs where plan_id = '${id}' order by created_at desc limit 1`);

// Repeating, with one person every time.
const local = sql(
  `select to_char(now() at time zone 'America/New_York' + interval '1 day', 'YYYY-MM-DD')`,
);
const weekday = new Date(`${local}T12:00:00Z`).getUTCDay();
const weekly = await plan(
  'repeat',
  { every_weeks: 1, weekdays: [weekday], first_day: local, from_time: '09:00', to_time: '09:00' },
  ben.id,
);
assert.equal(jobOf(weekly), '');
const asked = (await works(ben, 'work_plans', {})) as Json[];
assert.equal(asked[0]?.['id'], weekly);
assert(!/Test St|1234/.test(JSON.stringify(asked)), 'The plan gives away the address.');
assert.equal(
  message((await rpc(cy, 'answer_plan', { plan: weekly, agree: true })).body),
  'not_your_job',
);
await works(ben, 'answer_plan', { plan: weekly, agree: true, seen_price: 5000 });
const first = jobOf(weekly);
assert.equal(stateOf(weekly), 'booked');
await held(first);
pass('someone agrees to a repeating job, and the first visit is booked and its card held');

sql(
  `update jobs set starts_at = now(), ends_at = now() + interval '1 hour', earliest = now(), latest = now() where id = '${first}'`,
);
await works(ben, 'head_out', { job: first });
assert.equal(await works(ben, 'share_spot', { job: first, lat: 46.5, lon: -87.4 }), true);
await until(
  'The door was not looked up',
  `select count(*) from job_addresses where job_id = '${first}' and door_tries > 0`,
  '1',
);
// Where they set out from may be their home, so the pin waits until they are away from it.
const [near] = (await works(ana, 'where_is', { job: first })) as Json[];
assert.equal(near?.['lat'], null);
await works(ben, 'share_spot', { job: first, lat: 46.53, lon: -87.4 });
const [seen] = (await works(ana, 'where_is', { job: first })) as Json[];
assert.equal(seen?.['lat'], 46.53);
assert.deepEqual(await works(cy, 'where_is', { job: first }), []);
await works(ben, 'start_job', { job: first });
assert.equal(await works(ben, 'share_spot', { job: first, lat: 46.5, lon: -87.4 }), false);
assert.equal(sql(`select count(*) from private.spots where job_id = '${first}'`), '0');
pass('the customer sees them coming, nobody else does, and it is gone once they start');

await works(ben, 'submit_job', { job: first });
await works(ana, 'approve_job', { job: first });
await until(
  'The visit was not charged',
  `select state from payments where job_id = '${first}'`,
  'captured',
);
await until(
  'The worker’s share is missing',
  `select count(*) from earnings where job_id = '${first}'`,
  '1',
);
sql(
  `update plan_visits set day = day - 7 where plan_id = '${weekly}'; select private.run_plans('0 seconds')`,
);
const second = jobOf(weekly);
assert(second && second !== first);
assert.equal(sql(`select sum(cents) from private.ledger_entries`), '0');
await works(ana, 'cancel_job', { job: second, reason: 'schedule' });
await works(ana, 'end_plan', { plan: weekly });
sql("select private.run_plans('0 seconds')");
assert.equal(jobOf(weekly), second);
pass('each visit is paid on its own, the next one follows, and ending it stops them');

// Snow.
const snow = { weather: 'snow', amount: 2, monthly_limit: 3, finish_hours: 8 };
const plowing = await plan('weather', snow, ben.id, true);
await works(ben, 'answer_plan', { plan: plowing, agree: true, seen_price: 5000 });
await until(
  'The forecast was never read',
  `select checked_at is not null from private.weather_places where zip = '${zip}'`,
  't',
);
assert.equal(jobOf(plowing), '');
forecast(zip, 'snow', 3);
await until(
  'The snow booked nobody',
  `select state from jobs where plan_id = '${plowing}'`,
  'booked',
);
await held(jobOf(plowing));
sql(
  `update private.weather_places set next_at = now() where zip = '${zip}'; select private.wake('weather')`,
);
await new Promise((done) => setTimeout(done, 1500));
assert.equal(sql(`select count(*) from jobs where plan_id = '${plowing}'`), '1');
pass('three inches of snow book one visit, once');
forecast(zip, 'snow', 0.5);
await until(
  'The visit still stands',
  `select state from jobs where plan_id = '${plowing}'`,
  'cancelled',
);
await until(
  'The card is still held',
  `select state from payments where job_id = '${jobOf(plowing)}'`,
  'cancelled',
);
await works(ana, 'end_plan', { plan: plowing });
pass('when it does not snow after all, the visit is called off and the card let go');

// Right now.
sql(
  `update settings set value = '0' where key = 'quiet_to'; update settings set value = '24' where key = 'quiet_from'`,
);
const now = randomUUID();
await works(ana, 'post_job', {
  new_id: now,
  service,
  title: '',
  details: '',
  answers: {},
  address,
  access_notes: '',
  earliest: new Date().toISOString(),
  latest: new Date().toISOString(),
  pricing: 'fixed',
  price: 5000,
  job_hours: null,
  first_come: true,
  invite: [],
  soon: true,
});
await until(
  'The alert was not sent',
  `select count(*) from private.outbox where recipient = 'token-${cy.id}' and subject like 'Needed now%' and sent_at is not null`,
  '1',
);
assert(
  !/Test St|1234|49855/.test(pushes(cy) + pushes(ben)),
  'A notification gives away the address.',
);
await works(cy, 'take_job', {
  job: now,
  start: new Date(Date.now() + 60_000).toISOString(),
  seen_price: 5000,
});
pass('people nearby are told about a job for right now, and one takes it');
await works(ana, 'cancel_job', { job: now, reason: 'changed_mind' });
sql(
  `update settings set value = '8' where key = 'quiet_to'; update settings set value = '21' where key = 'quiet_from'; select public.fake_put('weather_${zip}', 'weather', '{}')`,
);
retire([ben, cy]);
