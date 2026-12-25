/** Helpers for checks that talk to the local backend over HTTP, the way the app does. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const status = JSON.parse(
  execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
) as Record<string, string>;
export const api = status['API_URL'] ?? 'http://127.0.0.1:54321';
export const key = status['PUBLISHABLE_KEY'] ?? status['ANON_KEY'] ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(api)) throw new Error('Local backend only.');

export type Json = Record<string, unknown>;
export async function call(
  path: string,
  options: { method?: string; token?: string | undefined; body?: Json } = {},
) {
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

export const sql = (query: string) =>
  execFileSync('docker', ['exec', 'supabase_db_illdoit', 'psql', '-U', 'postgres', '-Atc', query], {
    encoding: 'utf8',
  }).trim();

/** The code in the newest message waiting for this email address or phone number. */
export const codeFor = (recipient: string) =>
  /\b\d{6}\b/.exec(
    sql(
      `select body from private.outbox where recipient = '${recipient}' order by id desc limit 1`,
    ),
  )?.[0] ?? '';
export const message = (body: Json) => body['msg'] ?? body['message'];
export const pass = (what: string) => {
  console.log(`ok: ${what}`);
};

/** Signs in a new member with an emailed code. */
export async function join(email: string) {
  assert.equal((await call('/auth/v1/otp', { body: { email, create_user: true } })).status, 200);
  const { body } = await call('/auth/v1/verify', {
    body: { type: 'email', email, token: codeFor(email) },
  });
  const token = body['access_token'] as string;
  assert(token, JSON.stringify(body));
  return { token, id: (body['user'] as { id: string }).id };
}
