/**
 * The load test: 100,000 jobs, then many people at once doing what the app does, over HTTP. Needs a local backend it may fill.
 * pnpm test:load         150 people, each doing something every two seconds or so. Fails if anything is slow or breaks
 * pnpm test:load 300 20  300 people for 20 seconds
 * It fills the database the first time, which takes half a minute.
 * Afterwards the database is full of made-up people: pnpm db:reset
 */
import { execFile, execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { api, call, rpc, sql, type Json } from './local.ts';

const people = Number(process.argv[2] ?? 150);
const seconds = Number(process.argv[3] ?? 25);
/** Nobody should wait longer than this, 95 times out of 100. */
const patience = 800;

if (sql(`select count(*) from auth.users where email = 'load.1@example.com'`) === '0') {
  const began = Date.now();
  execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_illdoit', 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'],
    {
      input: readFileSync(new URL('seed-load.sql', import.meta.url)),
      stdio: ['pipe', 'inherit', 'inherit'],
    },
  );
  console.log(`Seeded in ${Math.round((Date.now() - began) / 1000)} s.`);
}
console.log(`${sql('select count(*) from jobs')} jobs.`);

// Everyone signs in once a month, so signing in is left out here. These tokens are made with the local backend's own key.
const secret = (
  JSON.parse(
    execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  ) as Record<string, string>
)['JWT_SECRET'];
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
function tokenFor(id: string, more: Json = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: id, role: 'authenticated', aud: 'authenticated', iss: `${api}/auth/v1`, iat: now, exp: now + 3600, ...more })}`;
  return `${body}.${createHmac('sha256', secret ?? '')
    .update(body)
    .digest('base64url')}`;
}
const person = (n: number) => `10ad0000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const any = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)] as T;
const between = (from: number, to: number) => from + Math.floor(Math.random() * (to - from + 1));
/** One in five is in the busy city. */
const worker = () => (Math.random() < 0.5 ? between(1, 1000) * 5 : between(1, 5000));
const customer = () => between(5001, 25000);
const as = (n: number) => ({ token: tokenFor(person(n)) });

const zips = ['48220', '48220', '90012', '10001', '60607', '77002', '98101'];
const services = sql(
  `select string_agg(distinct service_id, ',') from worker_services where worker_id = '${person(5)}'`,
).split(',');
const words = ['mow', 'my sink is leaking', 'walk my dog', 'couch', 'take the bins out', 'paint'];
const columns = 'id,title,state,starts_at,price_cents,worker_id,customer_id';
const get = (path: string, token: string) => call(`/rest/v1/${path}`, { method: 'GET', token });

/** Guests come from many places, and each may look only so often. */
const guest = () => `10.${between(0, 255)}.${between(0, 255)}.${between(1, 254)}`;
const offersOf = (n: number) =>
  get(`offers?select=*&worker_id=eq.${person(n)}&state=eq.sent&limit=200`, as(n).token);

/** The same as sql(), without stopping everything else meanwhile. */
const background = async (query: string) =>
  (
    await promisify(execFile)('docker', [
      'exec',
      'supabase_db_illdoit',
      'psql',
      '-U',
      'postgres',
      '-Atc',
      query,
    ])
  ).stdout.trim();

/** What people do, and how often. */
const doing: [string, number, () => Promise<{ status: number; body: Json }>][] = [
  [
    'search for a service',
    20,
    () => call('/rest/v1/rpc/search_services', { from: guest(), body: { query: any(words) } }),
  ],
  [
    'people nearby',
    10,
    () => call('/rest/v1/rpc/find_workers', { from: guest(), body: { near_zip: any(zips) } }),
  ],
  [
    'people for a service',
    12,
    () =>
      call('/rest/v1/rpc/find_workers', {
        from: guest(),
        body: { near_zip: any(zips), service: any(services) },
      }),
  ],
  [
    'a worker’s page',
    8,
    () =>
      call('/rest/v1/rpc/worker_page', {
        from: guest(),
        body: { worker: person(worker()), near_zip: any(zips) },
      }),
  ],
  ['jobs near a worker', 14, () => rpc(as(worker()), 'nearby_jobs', {})],
  [
    'my jobs',
    10,
    () => get(`jobs?select=${columns}&order=created_at.desc&limit=200`, as(customer()).token),
  ],
  [
    'a busy worker’s jobs',
    2,
    () => get(`jobs?select=${columns}&order=created_at.desc&limit=200`, as(5).token),
  ],
  ['my offers', 5, () => offersOf(worker())],
  ['my inbox', 8, () => get('threads?select=*&order=last_at.desc&limit=100', as(worker()).token)],
  [
    'my updates',
    5,
    () =>
      get(
        'notices?select=id,at,title,body,link,read_at&order=at.desc&limit=100',
        as(customer()).token,
      ),
  ],
  [
    'post a job',
    4,
    () => {
      const n = customer();
      const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
      return rpc(as(n), 'post_job', {
        new_id: randomUUID(),
        service: any(services),
        title: '',
        details: 'Please ring the bell.',
        answers: {},
        address: person(n),
        access_notes: '',
        earliest: soon(24),
        latest: soon(30),
        pricing: 'fixed',
        price: 5000,
        job_hours: null,
      });
    },
  ],
  [
    'send a message',
    2,
    () =>
      rpc(as(any(threads).from), 'send_message', {
        new_id: randomUUID(),
        job: any(threads).job,
        worker: person(5),
        body: 'On my way.',
      }),
  ],
];
const threads = [{ from: 5, job: '' }];

const took = new Map<string, number[]>();
const broke = new Map<string, Map<string, number>>();
const pool = doing.flatMap(([name, often, run]) =>
  Array.from({ length: often }, () => [name, run] as const),
);
async function measure(name: string, run: () => Promise<{ status: number; body: Json }>) {
  const began = performance.now();
  const { status, body } = await run();
  took.set(name, [...(took.get(name) ?? []), performance.now() - began]);
  if (status >= 300) {
    const why = `${status} ${String(body['message'])}`;
    const counts = broke.get(name) ?? new Map<string, number>();
    broke.set(name, counts.set(why, (counts.get(why) ?? 0) + 1));
  }
}
threads[0] = {
  from: 5,
  job: sql(
    `select job_id from threads join jobs j on j.id = job_id where threads.worker_id = '${person(5)}' order by (j.state = 'booked') desc limit 1`,
  ),
};
/** Everyone does one thing after another, with a pause in between, until the time is up. */
async function crowd(size: number, forSeconds: number, pause: () => number) {
  const stop = Date.now() + forSeconds * 1000;
  await Promise.all(
    Array.from({ length: size }, async () => {
      await new Promise((done) => setTimeout(done, Math.random() * pause()));
      while (Date.now() < stop) {
        const [name, run] = any(pool);
        await measure(name, run);
        await new Promise((done) => setTimeout(done, pause()));
      }
    }),
  );
  return [...took.values()].flat().length / forSeconds;
}
const at = (list: number[], share: number) =>
  Math.round(list.toSorted((a, b) => a - b)[Math.floor((list.length - 1) * share)] ?? 0);
let bad = false;
const line = (name: string, list: number[], limit: number) => {
  const slow = at(list, 0.95) > limit;
  bad ||= slow || broke.has(name);
  console.log(
    `${slow || broke.has(name) ? 'FAIL' : 'ok  '} ${name.padEnd(24)} ${String(list.length).padStart(6)} times  half within ${String(at(list, 0.5)).padStart(5)} ms  95% within ${String(at(list, 0.95)).padStart(5)} ms  worst ${String(at(list, 1)).padStart(5)} ms`,
    ...(broke.get(name) ?? []),
  );
};
const ordinary = await crowd(people, seconds, () => between(1000, 3000));
console.log(`\n${people} people for ${seconds} s, ${Math.round(ordinary)} requests a second:`);
for (const [name] of doing) line(name, took.get(name) ?? [], patience);

// How much it can take: 40 people who never stop to look. Slow is fine here, and breaking is not.
took.clear();
const most = await crowd(40, 10, () => 0);
console.log(`\nFlat out: ${Math.round(most)} requests a second.`);
for (const [name, why] of broke) console.log('FAIL', name, why);
bad ||= broke.size > 0;
console.log('');

// The console, one person at a time. A member of staff can wait a little longer.
sql(
  `insert into private.staff (user_id, role) values ('${person(5001)}', 'owner') on conflict do nothing`,
);
const staff = {
  token: tokenFor(person(5001), {
    aal: 'aal2',
    amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }],
  }),
};
const desk: [string, string, Json][] = [
  ['console: home', 'staff_home', {}],
  ['console: find a member', 'staff_find_members', { query: 'Quinn' }],
  ['console: find by email', 'staff_find_members', { query: 'load.77@example.com' }],
  ['console: jobs', 'staff_jobs', {}],
  ['console: find a job', 'staff_jobs', { query: 'mow' }],
  ['console: money', 'staff_money', {}],
  [
    'console: a busy member',
    'staff_member',
    { member: person(5), reason: 'Load test of the console' },
  ],
  [
    'console: turn work off',
    'save_flag',
    { name: 'lawn-garden', in_state: null, in_zip: null, on_now: false },
  ],
  [
    'console: turn it back on',
    'save_flag',
    { name: 'lawn-garden', in_state: null, in_zip: null, on_now: null },
  ],
];
for (const [name, fn, body] of desk) {
  await measure(name, () => rpc(staff, fn, body));
  line(name, took.get(name) ?? [], 3000);
}

// What the server does by itself. Each has to finish well before it starts again.
const alone: [string, string, number][] = [
  ['server: overdue jobs', 'select private.advance_jobs()', 20_000],
  ['server: money', 'select private.advance_money()', 20_000],
  ['server: telling people nearby', 'select private.alert_nearby()', 20_000],
  ['server: repeating plans', 'select private.run_plans()', 30_000],
  ['server: old messages', 'select private.sweep()', 20_000],
  ['server: checks', 'select private.watch_checks()', 20_000],
];
console.log('');
for (const [name, query, limit] of alone) {
  const began = performance.now();
  sql(query);
  line(name, [performance.now() - began], limit);
}

// Everyone at once for the same thing. Only one can have it, and nobody gets a broken answer.
const check = (what: string, good: boolean, more: unknown = '') => {
  bad ||= !good;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${what}`, more);
};
console.log('');
const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const wanted = sql(
  `select service_id from worker_services where worker_id = '${person(5)}' limit 1`,
);
const [same, prize] = [`service_id = '${wanted}'`, randomUUID()];
// People free all week, near the busy city, who may do this work.
const rivals =
  sql(`select string_agg(n::text, ',') from (select right(w.user_id::text, 12)::int as n from worker_profiles w join worker_services s on s.worker_id = w.user_id and ${same}
  where w.user_id::text like '10ad%' and w.user_id <> '${person(5)}' order by extensions.st_distance(w.location, (select point from private.zips where zip = '48220')) limit 20) x`)
    .split(',')
    .map(Number);
const host = Number(
  sql(
    `select right(user_id::text, 12)::int from addresses where zip = '48220' and user_id::text like '10ad%' limit 1`,
  ),
);
const posted = await rpc(as(host), 'post_job', {
  new_id: prize,
  service: wanted,
  title: '',
  details: '',
  answers: {},
  address: person(host),
  access_notes: '',
  earliest: soon(2),
  latest: soon(20),
  pricing: 'fixed',
  price: 5000,
  job_hours: null,
  first_come: true,
});
check('a job for the first who says yes is posted', posted.status === 200, posted.body);
const starts = sql(
  `select greatest(earliest, now() + interval '3 hours') from jobs where id = '${prize}'`,
);
const takes = await Promise.all(
  rivals.map((n) => rpc(as(n), 'take_job', { job: prize, start: starts, seen_price: 5000 })),
);
const won = takes.filter(({ status }) => status < 300).length;
check(
  `20 people take one job at the same moment, and one gets it`,
  won === 1 && takes.every(({ status, body }) => status < 300 || body['code'] === 'P0001'),
  won === 1 ? '' : takes.map(({ body }) => body['message'] ?? 'yes'),
);

// A storm over the busy city: 1,000 plans, looked at by five runs at once while people book, pause, and block.
const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
const snow = JSON.stringify(
  Array.from({ length: 8 }, (_, i) => ({
    weather: 'snow',
    hour: new Date(hour + (i - 4) * 3_600_000).toISOString(),
    value: 0.5,
  })),
);
const storm = performance.now();
sql(`select note_weather('48220', 'load', now(), '${snow}')`);
const runs = await Promise.all(
  Array.from({ length: 5 }, async () => {
    let looked = 0;
    for (;;) {
      const n = Number(await background('select private.watch_storms(20)'));
      if (!n) return looked;
      looked += n;
    }
  }),
);
const visits = sql(
  `select count(*) || ' ' || count(distinct plan_id) from plan_visits v join plans p on p.id = v.plan_id where p.sent_hash = 'load' and p.kind = 'weather' and v.state = 'made'`,
);
check(
  `a storm sets up 1,000 visits, one for each plan, in ${Math.round((performance.now() - storm) / 1000)} s`,
  visits === '1000 1000',
  `${visits}, ${runs.join('+')} looks`,
);
check(
  'nobody is booked twice at the same time',
  sql(`select count(*) from jobs a join jobs b on a.worker_id = b.worker_id and a.id < b.id and a.state in ('booked', 'en_route', 'in_progress') and b.state in ('booked', 'en_route', 'in_progress')
    and not a.fixing and not b.fixing and tstzrange(a.starts_at, a.ends_at) && tstzrange(b.starts_at, b.ends_at)`) ===
    '0',
);
check(
  'the ledger balances',
  sql(
    `select count(*) from (select 1 from private.ledger_entries group by txn_id having sum(cents) <> 0) x`,
  ) === '0',
);
if (bad) process.exit(1);
