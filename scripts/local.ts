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

/** Calls a database function as a member. */
export const rpc = (who: { token: string }, name: string, body: Json) =>
  call(`/rest/v1/rpc/${name}`, { token: who.token, body });
/** The same, for a step that has to work. */
export async function works(who: { token: string }, name: string, body: Json): Promise<unknown> {
  const { status, body: answer } = await rpc(who, name, body);
  assert(status < 300, `${name}: ${status} ${JSON.stringify(answer)}`);
  return answer;
}
export async function wallet(who: { token: string }, body: Json): Promise<Json> {
  const answer = await call('/functions/v1/wallet', { token: who.token, body });
  assert.equal(answer.status, 200, `wallet ${String(body['do'])}: ${JSON.stringify(answer.body)}`);
  return answer.body;
}
export async function addCard(who: { token: string }, test = 'works') {
  const { setup } = await wallet(who, { do: 'add_card' });
  await wallet(who, { do: 'card_added', setup, test });
}
/** Waits for something the server does by itself. */
export async function until(what: string, query: string, wanted: string) {
  let now = '';
  for (let tries = 0; tries < 60; tries++) {
    now = sql(query);
    if (now === wanted) return;
    await new Promise((done) => setTimeout(done, 250));
  }
  assert.fail(`${what}: still ${now || 'nothing'}, not ${wanted}`);
}
export const held = (job: string) =>
  until(
    'The card is not held',
    `select string_agg(distinct state, ',') from payments where job_id = '${job}' and goal <> 'void'`,
    'authorized',
  );
/** Phone and ID checks have their own tests. Here they are set directly. */
export function vouchFor(everyone: { id: string }[], workers: { id: string }[]) {
  const ids = (list: { id: string }[]) => list.map(({ id }) => `'${id}'`).join();
  sql(`update auth.users set phone = '1555' || right(translate(id::text, '-abcdef', ''), 7), phone_confirmed_at = now() where id in (${ids(everyone)});
    update accounts set adult_attested_at = now() where user_id in (${ids(everyone)});
    update profiles set display_name = 'Test Person' where user_id in (${ids(everyone)});
    insert into verifications (user_id, kind, status) select id, 'identity', 'passed' from auth.users where id in (${ids(workers)});`);
}
/** Takes a test's workers out of search. Their jobs stay, because the ledger is never deleted. */
export const retire = (workers: { id: string }[]) =>
  sql(
    `update worker_profiles set status = 'draft' where user_id in (${workers.map(({ id }) => `'${id}'`).join()})`,
  );
