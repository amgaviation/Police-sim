/**
 * Signs in against the local backend the way the app does, over HTTP.
 * Needs a running backend: pnpm db:start
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const status = JSON.parse(
  execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
) as Record<string, string>;
const api = status['API_URL'] ?? 'http://127.0.0.1:54321';
const key = status['PUBLISHABLE_KEY'] ?? status['ANON_KEY'] ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(api)) throw new Error('Local backend only.');

type Json = Record<string, unknown>;
async function call(path: string, options: { method?: string; token?: string; body?: Json } = {}) {
  const response = await fetch(api + path, {
    method: options.method ?? 'POST',
    headers: {
      apikey: key,
      'content-type': 'application/json',
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : {}) as Json };
}
const sql = (query: string) =>
  execFileSync('docker', ['exec', 'supabase_db_illdoit', 'psql', '-U', 'postgres', '-Atc', query], {
    encoding: 'utf8',
  }).trim();

/** The code in the newest message waiting for this email address or phone number. */
const codeFor = (recipient: string) =>
  /\b\d{6}\b/.exec(
    sql(
      `select body from private.outbox where recipient = '${recipient}' order by id desc limit 1`,
    ),
  )?.[0] ?? '';
const message = (body: Json) => body['msg'] ?? body['message'];

const run = Date.now().toString(36);
const email = `member-${run}@example.com`;
const phone = `1313555${String(Date.now() % 10000).padStart(4, '0')}`;
const pass = (what: string) => {
  console.log(`ok: ${what}`);
};

const phoneOnly = await call('/auth/v1/otp', { body: { phone, create_user: true } });
assert.notEqual(phoneOnly.status, 200, JSON.stringify(phoneOnly.body));
assert.equal(sql(`select count(*) from auth.users where phone = '${phone}'`), '0');
pass('an account cannot start with only a phone number');

assert.equal((await call('/auth/v1/otp', { body: { email, create_user: true } })).status, 200);
const wrong = await call('/auth/v1/verify', { body: { type: 'email', email, token: '000000' } });
assert.notEqual(wrong.status, 200);
pass('a wrong code is refused');

const code = codeFor(email);
const session = await call('/auth/v1/verify', { body: { type: 'email', email, token: code } });
assert.equal(session.status, 200, JSON.stringify(session.body));
const token = String(session.body['access_token']);
pass('an emailed code signs in');

const again = await call('/auth/v1/verify', { body: { type: 'email', email, token: code } });
assert.notEqual(again.status, 200);
pass('a code works once');

const mine = await call('/rest/v1/accounts?select=status', { method: 'GET', token });
assert.deepEqual(mine.body, [{ status: 'active' }]);
const guest = await call('/rest/v1/accounts?select=status', { method: 'GET' });
assert.notEqual(guest.status, 200);
pass('the member reads their account and a guest cannot');

const early = await call('/auth/v1/user', { method: 'PUT', token, body: { phone } });
assert.notEqual(early.status, 200);
assert.equal(sql(`select count(*) from private.outbox where recipient = '+${phone}'`), '0');
pass('a phone change without a recent sign-in check is refused, and sends nothing');

const allowed = await call('/rest/v1/rpc/allow_contact_change', { token, body: {} });
assert.equal(allowed.status, 204, JSON.stringify(allowed.body));
const canada = await call('/auth/v1/user', {
  method: 'PUT',
  token,
  body: { phone: '14165550123' },
});
assert.notEqual(canada.status, 200);
pass('a non-US number gets no text');

const added = await call('/auth/v1/user', { method: 'PUT', token, body: { phone } });
assert.equal(added.status, 200, JSON.stringify(added.body));
const smsCode = codeFor(`+${phone}`);
const verified = await call('/auth/v1/verify', {
  body: { type: 'phone_change', phone, token: smsCode },
});
assert.equal(verified.status, 200, JSON.stringify(verified.body));
assert.equal(
  sql(`select phone_confirmed_at is not null from auth.users where phone = '${phone}'`),
  't',
);
pass('a texted code verifies the phone number');

const byPhone = await call('/auth/v1/otp', { body: { phone, create_user: false } });
assert.notEqual(byPhone.status, 200, 'A phone number alone must not sign in.');
pass('a verified phone number cannot sign in');

const planted = await call('/auth/v1/user', {
  method: 'PUT',
  token,
  body: { password: 'a-long-planted-password' },
});
assert.notEqual(planted.status, 200, JSON.stringify(planted.body));
pass('a password cannot be added to an account');

const factor = await call('/auth/v1/factors', {
  token,
  body: { factor_type: 'totp', friendly_name: 'mine' },
});
assert.notEqual(factor.status, 200, JSON.stringify(factor.body));
pass('a member cannot enroll an authenticator');

const other = `other-${run}@example.com`;
sql(`update private.sensitive_grants set expires_at = now() - interval '1 minute'`);
const late = await call('/auth/v1/user', { method: 'PUT', token, body: { email: other } });
assert.equal(message(late.body), 'sign_in_again', JSON.stringify(late));
assert.equal(codeFor(other), '');
pass('an email change without a recent sign-in is refused, and emails nobody');

await call('/rest/v1/rpc/allow_contact_change', { token, body: {} });
const moved = await call('/auth/v1/user', { method: 'PUT', token, body: { email: other } });
assert.equal(moved.status, 200, JSON.stringify(moved.body));
for (const address of [email, other]) {
  const confirmed = await call('/auth/v1/verify', {
    body: { type: 'email_change', email: address, token: codeFor(address) },
  });
  assert.equal(confirmed.status, 200, `${address}: ${JSON.stringify(confirmed.body)}`);
}
assert.equal(sql(`select count(*) from auth.users where email = '${other}'`), '1');
pass('an email change needs a code from both addresses');

sql(`delete from auth.users where email in ('${email}', '${other}')`);
