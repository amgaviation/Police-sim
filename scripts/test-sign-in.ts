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
const mail = status['MAILPIT_URL'] ?? status['INBUCKET_URL'] ?? 'http://127.0.0.1:54324';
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

async function emailedCode(to: string): Promise<string> {
  for (let tries = 0; tries < 12; tries++) {
    const found = (await (
      await fetch(`${mail}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)
    ).json()) as { messages: { ID: string }[] };
    const [newest] = found.messages;
    if (newest) {
      const message = (await (await fetch(`${mail}/api/v1/message/${newest.ID}`)).json()) as {
        Text: string;
      };
      const code = /\b\d{6}\b/.exec(message.Text)?.[0];
      if (code) return code;
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`No code arrived for ${to}`);
}

// Auth loads our email templates a few seconds after the backend starts. Until then its emails carry no code.
async function emailReady() {
  for (let tries = 0; tries < 15; tries++) {
    const address = `ready-${Date.now().toString(36)}@example.com`;
    await call('/auth/v1/otp', { body: { email: address } });
    try {
      await emailedCode(address);
      return;
    } catch {
      console.log('Waiting for the email templates to load');
    }
  }
  throw new Error('The email templates never loaded.');
}
await emailReady();

const run = Date.now().toString(36);
const email = `member-${run}@example.com`;
const phone = `1313555${String(Date.now() % 10000).padStart(4, '0')}`;
const pass = (what: string) => {
  console.log(`ok: ${what}`);
};

const phoneOnly = await call('/auth/v1/otp', { body: { phone, create_user: true } });
assert.notEqual(phoneOnly.status, 200);
assert.equal(sql(`select count(*) from auth.users where phone = '${phone}'`), '0');
pass('an account cannot start with only a phone number');

assert.equal((await call('/auth/v1/otp', { body: { email, create_user: true } })).status, 200);
const wrong = await call('/auth/v1/verify', { body: { type: 'email', email, token: '000000' } });
assert.notEqual(wrong.status, 200);
pass('a wrong code is refused');

const code = await emailedCode(email);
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
const text = sql(
  `select body from private.outbox where recipient = '+${phone}' order by id desc limit 1`,
);
const smsCode = /\b\d{6}\b/.exec(text)?.[0] ?? '';
const verified = await call('/auth/v1/verify', {
  body: { type: 'phone_change', phone, token: smsCode },
});
assert.equal(verified.status, 200, JSON.stringify(verified.body));
assert.equal(
  sql(`select phone_confirmed_at is not null from auth.users where phone = '${phone}'`),
  't',
);
pass('a texted code verifies the phone number');

const other = `other-${run}@example.com`;
const stolen = await call('/auth/v1/user', { method: 'PUT', token, body: { email: other } });
assert.equal(stolen.status, 200, JSON.stringify(stolen.body));
sql(`update private.sensitive_grants set expires_at = now() - interval '1 minute'`);
const later = await call('/auth/v1/user', { method: 'PUT', token, body: { email: `x${other}` } });
assert.notEqual(later.status, 200);
pass('an email change needs the same recent sign-in');

sql(`delete from auth.users where email = '${email}'`);
