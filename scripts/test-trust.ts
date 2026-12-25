/**
 * ID and background checks, the picture check, an unlicensed worker, sharing a job, and deleting an account, over HTTP.
 * Needs a running backend: pnpm db:start
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  addCard,
  api,
  call,
  codeFor,
  held,
  join,
  key,
  message,
  pass,
  plainJpeg,
  rpc,
  sql,
  until,
  works,
  type Json,
} from './local.ts';
import { clip } from './fixtures/clip.ts';

const run = Date.now().toString(36);
const [ana, ben] = [
  await join(`ana-trust-${run}@example.com`),
  await join(`ben-trust-${run}@example.com`),
];
const terms = (name: string) => sql(`select value #>> '{}' from settings where key = '${name}'`);
sql(`update auth.users set phone = '1555' || right(translate(id::text, '-abcdef', ''), 7), phone_confirmed_at = now() where id in ('${ana.id}', '${ben.id}');
  update profiles set display_name = 'Test Person' where user_id in ('${ana.id}', '${ben.id}')`);
const check = async (who: { token: string }, body: Json) =>
  call('/functions/v1/check', { token: who.token, body });
const start = (who: { token: string }, kind: string) => check(who, { do: 'start', kind });

const before = await start(ben, 'identity');
assert.equal(message(before.body), 'adult_required');
for (const who of [ana, ben]) await works(who, 'agree', { seen: terms('terms_version') });
await works(ben, 'agree', { seen: terms('work_terms_version'), to_work: true });
pass('nobody gets far without agreeing to the terms');

assert.equal((await check({ token: key }, { do: 'start', kind: 'identity' })).status, 401);
const [one, two] = await Promise.all([start(ben, 'identity'), start(ben, 'identity')]);
assert.deepEqual(
  [one.body, two.body],
  [
    { url: null, fake: true },
    { url: null, fake: true },
  ],
);
assert.equal(sql(`select count(*) from private.check_runs where user_id = '${ben.id}'`), '1');
pass('two taps open one ID check');

const finish = async (kind: string, outcome: string, person?: string) => {
  const done = await check(ben, { do: 'fake', kind, outcome, ...(person ? { person } : {}) });
  assert.equal(done.status, 200, JSON.stringify(done.body));
};
const standing = (kind: string) =>
  sql(
    `select status || coalesce(':' || problem, '') from verifications where user_id = '${ben.id}' and kind = '${kind}'`,
  );
await finish('identity', 'blurry');
assert.equal(standing('identity'), 'failed:document');
await start(ben, 'identity');
await finish('identity', 'passes');
assert.equal(standing('identity'), 'passed');
pass('a blurry photo can be tried again');

const wire = sql(
  "select id from services where trade = 'electrical' and 'fixed' = any (pricing) order by id limit 1",
);
for (const [table, body] of [
  ['worker_profiles', { state: 'MI', zip: '48220' }],
  ['worker_services', { service_id: wire, pricing: 'fixed', rate_cents: 9000 }],
  [
    'worker_services',
    { service_id: 'mow-lawn', pricing: 'fixed', rate_cents: 4000, instant_book: true },
  ],
] as const) {
  const added = await call(`/rest/v1/${table}`, { token: ben.token, body });
  assert.equal(added.status, 201, JSON.stringify(added.body));
}
await start(ben, 'background');
await finish('background', 'needs_review');
assert.equal(standing('background'), 'review:review');
await finish('background', 'clear', 'A Friend|1980-2-2');
assert.equal(standing('background'), 'review:unsure', 'A clean report about someone else counts.');
await finish('background', 'clear');
assert.equal(standing('background'), 'passed');
await works(ben, 'go_live', {});
pass('ID, background check, and going live');

await works(ana, 'agree', { seen: terms('terms_version') });
const home = randomUUID();
sql(
  `insert into addresses (id, user_id, label, line1, city, state, zip) values ('${home}', '${ana.id}', 'Home', '1 Test St', 'Ferndale', 'MI', '48220')`,
);
await addCard(ana);
const post = async (service: string, title: string) => {
  const job = randomUUID();
  const day = 86_400_000;
  await works(ana, 'post_job', {
    new_id: job,
    service,
    title,
    details: '',
    answers: {},
    address: home,
    access_notes: '',
    earliest: new Date(Date.now() + day).toISOString(),
    latest: new Date(Date.now() + day + 4 * 3_600_000).toISOString(),
    pricing: 'fixed',
    price: 9000,
    job_hours: null,
    first_come: false,
    invite: [],
  });
  return job;
};
const offer = (job: string) =>
  rpc(ben, 'make_offer', {
    new_id: randomUUID(),
    job,
    price: 9000,
    job_hours: null,
    start: new Date(Date.now() + 25 * 3_600_000).toISOString(),
    minutes: 60,
    message: '',
  });
sql(
  `insert into license_rules (state, trade, license_required, license_name, source_url) select 'MI', 'electrical', true, 'Test only', 'https://example.gov' where not exists (select 1 from license_rules where state = 'MI' and trade = 'electrical')`,
);
const wiring = sql(
  `select status from license_rules where state = 'MI' and trade = 'electrical' and status = 'approved'`,
)
  ? null
  : await post(wire, 'Move a light switch');
if (wiring) {
  const refused = await offer(wiring);
  assert(
    refused.status >= 400 && refused.status !== 404,
    'An unlicensed worker made an offer on licensed work.',
  );
  const booked = await rpc(ben, 'take_job', {
    job: wiring,
    start: new Date(Date.now() + 25 * 3_600_000).toISOString(),
    seen_price: 9000,
  });
  assert(booked.status >= 400 && booked.status !== 404, JSON.stringify(booked.body));
  assert.equal(sql(`select count(*) from offers where job_id = '${wiring}'`), '0');
}
pass('a worker without a license cannot offer on or take licensed work');

const mow = await post('mow-lawn', 'Mow the front');
const send = async (id: string) => {
  const asked = new URLSearchParams({ id, job: mow, kind: 'job' }).toString();
  return fetch(`${api}/functions/v1/photo?${asked}`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${ana.token}`, 'content-type': 'image/jpeg' },
    body: new Uint8Array(plainJpeg),
  });
};
const verdict = (id: string, body: Json) =>
  sql(`select fake_put('look_${id}', 'moderation', '${JSON.stringify(body)}')`);
const [fine, odd, bad] = [randomUUID(), randomUUID(), randomUUID()];
verdict(odd, { verdict: 'hold', why: 'Weapons' });
verdict(bad, { verdict: 'refuse', why: 'Explicit' });
assert.deepEqual(await (await send(fine)).json(), { id: fine, held: false });
assert.deepEqual(await (await send(odd)).json(), { id: odd, held: true });
assert.equal((await send(bad)).status, 422);
const seen = await call(`/rest/v1/job_photos?job_id=eq.${mow}&select=id`, {
  method: 'GET',
  token: ben.token,
});
assert.deepEqual(seen.body, [{ id: fine }]);
assert.equal(sql(`select count(*) from storage.objects where name = '${bad}'`), '0');
pass('pictures are checked before anyone sees them');

const film = async (stills = 4, video: Uint8Array = clip) => {
  const id = randomUUID();
  const sizes = Array.from({ length: stills }, () => plainJpeg.length).join(',');
  const asked = new URLSearchParams({ id, job: mow, kind: 'job', stills: sizes }).toString();
  const answer = await fetch(`${api}/functions/v1/photo?${asked}`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${ana.token}` },
    body: new Uint8Array(
      Buffer.concat([...Array.from({ length: stills }, () => plainJpeg), video]),
    ),
  });
  return { id, status: answer.status, body: (await answer.json()) as Json };
};
const watch = (who: { token: string }, name: string) =>
  fetch(`${api}/storage/v1/object/authenticated/job-photos/${name}`, {
    headers: { apikey: key, authorization: `Bearer ${who.token}` },
  });
assert.equal((await film(1)).status, 400);
assert.equal((await film(4, clip.subarray(0, 4000))).status, 415);
const first = await film();
assert.deepEqual(first.body, { id: first.id, held: true }, 'Someone new shows a video unseen.');
assert.notEqual((await watch(ben, first.id)).status, 200);
const mine = await watch(ana, first.id);
assert.equal(mine.headers.get('content-type'), 'video/mp4');
const kept = Buffer.from(await mine.arrayBuffer());
assert.equal(kept.length, clip.length);
assert(clip.includes('+42.4607') && !kept.includes('+42.4607'), 'The place is still there.');
sql(`update job_photos set ready = true, held = false where id = '${first.id}'`);
assert.equal((await watch(ben, first.id)).status, 200);
assert.equal((await watch(ben, `${first.id}-still`)).status, 200);
sql(`delete from job_photos where id = '${first.id}'`);
pass('a video loses its location, and a person watches the first one from someone new');

const challenge = await works(ben, 'new_challenge', {});
const phone = randomUUID();
const prove = (token: string) => check(ben, { do: 'prove', phone, platform: 'android', token });
assert.deepEqual((await prove(`fake:${String(challenge)}`)).body, { proved: true });
assert.equal((await prove(`fake:${String(challenge)}`)).status, 409);
pass('a phone proves itself once for each challenge');

const event = (id: string) => JSON.stringify({ id, type: 'x', ref: 'none' });
const forged = await fetch(`${api}/functions/v1/hook/identity`, {
  method: 'POST',
  headers: { 'stripe-signature': 't=1,v1=00' },
  body: event('evt'),
});
assert.equal(forged.status, 400);
pass('a forged message from the ID provider is refused');

assert((await offer(mow)).status < 300);
await works(ana, 'accept_offer', {
  offer: sql(`select id from offers where job_id = '${mow}'`),
  seen_total: 9000,
});
await held(mow);
const link = await works(ana, 'share_job', { job: mow });
const shared = await call('/rest/v1/rpc/shared_trip', { body: { link } });
assert.equal((shared.body as unknown as Json[])[0]?.['title'], 'Mow a lawn');
assert(!JSON.stringify(shared.body).includes('Test St'));
pass('a shared link shows the job without the address');

const early = await rpc(ana, 'close_account', {});
assert.equal(message(early.body), 'jobs_open');
await works(ana, 'cancel_job', { job: mow, reason: 'changed_mind' });
await until(
  'The card is not released',
  `select count(*) from payments where job_id = '${mow}' and state in ('planned', 'authorized')`,
  '0',
);
await works(ana, 'close_account', {});
const email = `ana-trust-${run}@example.com`;
const goodbye = sql(
  `select count(*) from private.outbox where recipient = '${email}' and subject like '%deleting%'`,
);
assert.equal(goodbye, '1');
await works(ana, 'keep_account', {});
await works(ana, 'close_account', {});
sql(
  `update accounts set closing_at = now() - interval '8 days' where user_id = '${ana.id}'; select private.erase_due()`,
);
assert.equal(sql(`select status from accounts where user_id = '${ana.id}'`), 'erased');
await until(
  'The photos are still there',
  `select count(*) from storage.objects where name in ('${fine}', '${odd}')`,
  '0',
);
await until(
  'Something is not erased',
  'select count(*) from private.erasures where done_at is null',
  '0',
);
const after = await call('/auth/v1/user', { method: 'GET', token: ana.token });
assert(after.status >= 400, 'The old sign-in still works.');
const again = await join(email);
assert.notEqual(again.id, ana.id);
assert(codeFor(email));
pass('a deleted account is gone, and the email address is free again');
sql(`update worker_profiles set status = 'draft' where user_id = '${ben.id}'`);
sql("delete from license_rules where license_name = 'Test only'");
