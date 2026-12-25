/**
 * Runs a job from post to reviews over HTTP, with two workers racing for it and a photo that carries a location.
 * Needs a running backend: pnpm db:start
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient, REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { api, call, join, key, message, pass, sql, type Json } from './local.ts';

const run = Date.now().toString(36);
const [ana, ben, cy] = [
  await join(`ana-${run}@example.com`),
  await join(`ben-${run}@example.com`),
  await join(`cy-${run}@example.com`),
];
const everyone = `'${ana.id}', '${ben.id}', '${cy.id}'`;
const rpc = (who: { token: string }, name: string, body: Json) =>
  call(`/rest/v1/rpc/${name}`, { token: who.token, body });
const works = async (who: { token: string }, name: string, body: Json) => {
  const { status, body: answer } = await rpc(who, name, body);
  assert(status < 300, `${name}: ${status} ${JSON.stringify(answer)}`);
  return answer as unknown;
};

// Phone and ID checks have their own tests. Here they are set directly.
sql(`update auth.users set phone = '1555' || right(translate(id::text, '-abcdef', ''), 7), phone_confirmed_at = now() where id in (${everyone});
  update accounts set adult_attested_at = now() where user_id in (${everyone});
  update profiles set display_name = 'Test Person' where user_id in (${everyone});
  insert into verifications (user_id, kind, status) values ('${ben.id}', 'identity', 'passed'), ('${cy.id}', 'identity', 'passed');`);
const service = sql(
  "select id from services where tier = 1 and trade is null and 'fixed' = any (pricing) order by id limit 1",
);
for (const worker of [ben, cy]) {
  for (const [table, body] of [
    ['worker_profiles', { state: 'MI', zip: '48220', time_zone: 'America/New_York' }],
    ['worker_services', { service_id: service, pricing: 'fixed', rate_cents: 4000 }],
  ] as const) {
    const added = await call(`/rest/v1/${table}`, { token: worker.token, body });
    assert.equal(added.status, 201, JSON.stringify(added.body));
  }
  await works(worker, 'go_live', {});
}
pass('two workers go live');

const phone = createClient(api, key, { auth: { persistSession: false } });
await phone.realtime.setAuth(ana.token);
const heard: string[] = [];
const listen = (topic: string) =>
  new Promise<string>((done) => {
    phone
      .channel(topic, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, ({ payload }) =>
        heard.push(String((payload as Json)['about'])),
      )
      .subscribe((status) => {
        if (status !== REALTIME_SUBSCRIBE_STATES.CLOSED) done(status);
      });
  });
assert.equal(await listen(`member:${ana.id}`), 'SUBSCRIBED');
assert.equal(await listen(`member:${ben.id}`), 'CHANNEL_ERROR');
pass('a member hears only their own channel');

const address = randomUUID();
sql(
  `insert into addresses (id, user_id, label, line1, city, state, zip) values ('${address}', '${ana.id}', 'Home', '1 Test St', 'Ferndale', 'MI', '48220')`,
);
const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
const job = randomUUID();
const post = {
  new_id: job,
  service,
  title: '',
  details: 'By the side door',
  answers: {},
  address,
  access_notes: 'Gate code 1234',
  earliest: hours(1),
  latest: hours(5),
  pricing: 'fixed',
  price: 4000,
  job_hours: null,
};
assert.deepEqual(await Promise.all([works(ana, 'post_job', post), works(ana, 'post_job', post)]), [
  'open',
  'open',
]);
assert.equal(sql(`select count(*) from jobs where customer_id = '${ana.id}'`), '1');
pass('posting twice at once makes one job');

const offers = [
  { worker: ben, id: randomUUID() },
  { worker: cy, id: randomUUID() },
];
for (const { worker, id } of offers) {
  const seen = (await works(worker, 'nearby_jobs', {})) as Json[];
  const found = seen.find((j) => j['id'] === job);
  assert(found, 'The job is not in the feed.');
  assert(!JSON.stringify(found).match(/48220|Test St|1234/), 'The feed gives away the address.');
  await works(worker, 'make_offer', {
    new_id: id,
    job,
    price: 4000,
    job_hours: null,
    start: hours(2),
    minutes: 60,
    message: '',
  });
}
pass('both see the job without its address, and offer');

const accepted = await Promise.all(
  offers.map(({ id }) => rpc(ana, 'accept_offer', { offer: id, seen_total: 4000 })),
);
assert.deepEqual(
  accepted.map((a) => a.status < 300).sort(),
  [false, true],
  JSON.stringify(accepted),
);
const winner = accepted[0]?.status === 204 ? ben : cy;
const loser = winner === ben ? cy : ben;
pass('accepting both at once books only one');

// A tiny JPEG with a location written into it.
const plain = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCOiiisTnP/2Q==',
  'base64',
);
const note = Buffer.from('Exif\0\0GPS 42.4606,-83.1346');
const size = Buffer.alloc(2);
size.writeUInt16BE(note.length + 2);
const located = Buffer.concat([
  plain.subarray(0, 2),
  Buffer.from([0xff, 0xe1]),
  size,
  note,
  plain.subarray(2),
]);
const photo = randomUUID();
const send = (
  who: { token: string },
  id: string,
  body: Uint8Array<ArrayBuffer> | string,
  kind = 'job',
) =>
  fetch(`${api}/functions/v1/photo?id=${id}&job=${job}&kind=${kind}`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${who.token}`, 'content-type': 'image/jpeg' },
    body,
  });
const stored = await send(ana, photo, new Uint8Array(located));
assert.equal(stored.status, 200, await stored.text());
assert.equal((await send(loser, randomUUID(), new Uint8Array(located))).status, 403);
assert.equal((await send(ana, randomUUID(), '<svg/>')).status, 415);
const open = (who?: { token: string }) =>
  fetch(`${api}/storage/v1/object/authenticated/job-photos/${photo}`, {
    headers: { apikey: key, ...(who ? { authorization: `Bearer ${who.token}` } : {}) },
  });
const served = await open(winner);
assert.equal(served.status, 200);
assert(!Buffer.from(await served.arrayBuffer()).includes('GPS'), 'The location is still there.');
assert.notEqual((await open(loser)).status, 200);
assert.notEqual((await open()).status, 200);
const direct = await fetch(`${api}/storage/v1/object/job-photos/${randomUUID()}`, {
  method: 'POST',
  headers: { apikey: key, authorization: `Bearer ${ana.token}`, 'content-type': 'image/jpeg' },
  body: new Uint8Array(located),
});
assert.notEqual(direct.status, 200);
pass('a photo loses its location, and only the two people on the job can open it');

for (const step of ['head_out', 'start_job', 'submit_job']) await works(winner, step, { job });
assert.equal(message((await rpc(winner, 'approve_job', { job })).body), 'not_your_job');
await works(ana, 'approve_job', { job });
await works(ana, 'leave_review', { job, stars: 5, body: 'Quick and tidy' });
await works(winner, 'leave_review', { job, stars: 5, body: '' });
const found = (await call('/rest/v1/rpc/find_workers', { body: { near_zip: '48220', service } }))
  .body as unknown as Json[];
assert.equal(found.find((w) => w['worker_id'] === winner.id)?.['reviews'], 1);
pass('the job is done, approved, and reviewed on both sides');

await new Promise((done) => setTimeout(done, 1500));
assert(heard.includes('offer') && heard.includes('job') && heard.includes('review'), heard.join());
pass('the customer’s phone was told about each change');

await phone.removeAllChannels();
sql(`delete from reviews where job_id = '${job}'; delete from offers where job_id = '${job}'; delete from jobs where id = '${job}';
  delete from auth.users where id in (${everyone})`);
