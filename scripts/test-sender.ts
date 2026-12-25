/**
 * Checks that a waiting message leaves through the "send" Edge Function on its own.
 * Needs a running backend: pnpm db:start
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const sql = (query: string) =>
  execFileSync('docker', ['exec', 'supabase_db_illdoit', 'psql', '-U', 'postgres', '-Atc', query], {
    encoding: 'utf8',
  }).trim();

const [id] = sql(
  "insert into private.outbox (channel, recipient, body) values ('sms', '+13135550100', 'Hello') returning id",
).split('\n');
assert(id);
let row = '';
for (let tries = 0; tries < 60 && !row.startsWith('t'); tries++) {
  await new Promise((done) => setTimeout(done, 500));
  row = sql(`select sent_at is not null, body, problem from private.outbox where id = ${id}`);
}
assert.equal(row, 't|Hello|', 'The message was not sent.');
console.log('ok: the database wakes the sender, and the fake keeps the text readable');

// More than one batch in one transaction, with a sign-in code last.
sql(`insert into private.outbox (channel, recipient, subject, body) select 'push', 'test-batch', 'x', 'x' from generate_series(1, 250);
  insert into private.outbox (channel, recipient, subject, body) values ('email', 'test-batch@example.com', 'Code', '123456')`);
let left = '';
for (let tries = 0; tries < 60 && left !== '0'; tries++) {
  await new Promise((done) => setTimeout(done, 500));
  left = sql(
    `select count(*) from private.outbox where recipient like 'test-batch%' and sent_at is null`,
  );
}
assert.equal(left, '0', 'One wake-up did not send everything.');
assert.equal(
  sql(
    `select bool_and(e.sent_at <= p.sent_at) from private.outbox e, private.outbox p where e.recipient = 'test-batch@example.com' and p.recipient = 'test-batch' and p.id > (select min(id) + 100 from private.outbox where recipient = 'test-batch')`,
  ),
  't',
);
sql(`delete from private.outbox where recipient like 'test-batch%'`);
console.log('ok: one wake-up sends everything, and a code never waits behind notifications');

const refused = await fetch('http://127.0.0.1:54321/functions/v1/send', {
  method: 'POST',
  headers: { 'x-sender-key': 'wrong' },
});
assert.equal(refused.status, 403);
console.log('ok: a caller without the database’s key is refused');
sql(`delete from private.outbox where id = ${id}`);
