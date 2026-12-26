/**
 * Fills the local backend with made-up neighbors near ZIP code 48220, so the app has people and jobs to show.
 * Safe to run again. Needs a running backend: pnpm db:start
 */
import { addCard, join, sql } from './local.ts';

interface Neighbor {
  name: string;
  about: string;
  zip: string;
  state?: string;
  background: boolean;
  /** Service, how they charge, cents, minutes, instant booking. */
  does: [string, 'fixed' | 'hourly' | 'per_visit', number, number, boolean][];
  reviews: [number, string][];
}
const neighbors: Neighbor[] = [
  {
    name: 'Marcus Bell',
    about: 'Lawns, hedges, and leaves. I bring my own mower and clean up after.',
    zip: '48220',
    background: true,
    does: [
      ['mow-lawn', 'fixed', 4500, 60, true],
      ['rake-leaves', 'hourly', 3000, 60, true],
    ],
    reviews: [
      [5, 'On time, neat edges, and he shut the gate behind him.'],
      [5, 'Best the yard has looked all year.'],
      [4, 'Good job. Missed a strip by the fence and came back for it.'],
    ],
  },
  {
    name: 'Dana Ortiz',
    about: 'I fix the small things that never get done. Shelves, doors, drywall, a leaky trap.',
    zip: '48237',
    background: true,
    does: [
      ['mow-lawn', 'fixed', 5000, 60, false],
      ['mount-tv', 'fixed', 9000, 90, true],
    ],
    reviews: [
      [5, 'TV is level and the wires are hidden. Took an hour.'],
      [5, 'Explained everything and left no dust.'],
    ],
  },
  {
    name: 'Priya Nair',
    about: 'Dog person. Long walks, honest updates, treats only if you say so.',
    zip: '48067',
    background: true,
    does: [
      ['walk-dog', 'per_visit', 2200, 30, true],
      ['mow-lawn', 'fixed', 4000, 60, false],
    ],
    reviews: [[5, 'Our beagle waits by the window for her now.']],
  },
  {
    name: 'Walt Jensen',
    about: 'Retired, strong back, big truck.',
    zip: '48071',
    background: false,
    does: [['mow-lawn', 'fixed', 5500, 90, true]],
    reviews: [],
  },
];
const q = (text: string) => `'${text.replaceAll("'", "''")}'`;
const known = (id: string) => sql(`select count(*) from services where id = ${q(id)}`) === '1';

const ready = (id: string, name: string, n: number) =>
  sql(`update auth.users set phone = '1555010${String(n).padStart(4, '0')}', phone_confirmed_at = now() where id = '${id}';
    update accounts set adult_attested_at = now(), terms_version = private.setting_text('terms_version'), work_terms_version = private.setting_text('work_terms_version') where user_id = '${id}';
    update profiles set display_name = ${q(name)} where user_id = '${id}';`);

const customer = await join('demo.customer@example.com');
ready(customer.id, 'Sam Carter', 1);
sql(`insert into addresses (user_id, label, line1, city, state, zip)
  select '${customer.id}', 'Home', '100 Example St', 'Ferndale', 'MI', '48220'
  where not exists (select 1 from addresses where user_id = '${customer.id}')`);
if (sql(`select count(*) from cards where user_id = '${customer.id}'`) === '0')
  await addCard(customer);

for (const [n, who] of neighbors.entries()) {
  const email = `demo.${who.name.toLowerCase().replace(' ', '.')}@example.com`;
  const { id } = await join(email);
  ready(id, who.name, n + 10);
  sql(`insert into verifications (user_id, kind, status) select '${id}', k, 'passed'
      from unnest(array['identity'${who.background ? ", 'background'" : ''}]) k
      where not exists (select 1 from verifications v where v.user_id = '${id}' and v.kind = k);
    insert into worker_profiles (user_id, about, state, zip, radius_miles)
      values ('${id}', ${q(who.about)}, 'MI', '${who.zip}', 15) on conflict (user_id) do nothing;
    insert into worker_hours (worker_id, weekday, starts, ends) select '${id}', d, '08:00', '19:00' from generate_series(0, 6) d
      where not exists (select 1 from worker_hours h where h.worker_id = '${id}');`);
  const first = who.does.find(([service]) => known(service));
  for (const [service, pricing, rate, minutes, instant] of who.does) {
    if (!known(service)) throw new Error(`No service called ${service}.`);
    sql(`insert into worker_services (worker_id, service_id, pricing, rate_cents, minutes, instant_book)
      values ('${id}', '${service}', '${pricing}', ${rate}, ${minutes}, ${instant}) on conflict do nothing`);
  }
  sql(`update worker_profiles set status = 'active' where user_id = '${id}' and status = 'draft'`);
  if (sql(`select count(*) from jobs where worker_id = '${id}'`) !== '0' || !first) continue;
  for (const [i, [stars, body]] of who.reviews.entries()) {
    const start = `now() - interval '${20 * (i + 1) + n} days'`;
    sql(`with job as (
        insert into jobs (id, customer_id, worker_id, service_id, title, tier, pricing, price_cents, state, earliest, latest,
          starts_at, ends_at, city, in_state, zip, point, time_zone, booked_by, sent_hash, created_at, booked_at, submitted_at, completed_at)
        select gen_random_uuid(), '${customer.id}', '${id}', s.id, s.name, s.tier, 'fixed', ${first[2]}, 'completed', ${start}, ${start},
          ${start}, ${start} + interval '1 hour', 'Ferndale', 'MI', '48220', w.location, w.time_zone, 'offer', '', ${start}, ${start}, ${start}, ${start}
        from services s, worker_profiles w where s.id = '${first[0]}' and w.user_id = '${id}' returning id),
      thread as (insert into threads (job_id, worker_id, customer_id, last_at) select id, '${id}', '${customer.id}', ${start} from job)
      insert into reviews (job_id, author_id, subject_id, of_worker, stars, body, written_at, shown_at)
      select id, '${customer.id}', '${id}', true, ${stars}, ${q(body)}, ${start}, ${start} from job`);
  }
}
// Someone to run the admin console, and a few things waiting for them.
const owner = await join('demo.owner@example.com');
sql(`update profiles set display_name = 'Robin Lake' where user_id = '${owner.id}';
  insert into private.staff (user_id, role) values ('${owner.id}', 'owner') on conflict do nothing;
  insert into worker_licenses (worker_id, trade, state, number, expires_on)
  select w.user_id, 'electrical', 'MI', 'DEMO-0001', current_date + 300 from worker_profiles w join profiles p using (user_id)
  where p.display_name = 'Dana Ortiz' and not exists (select 1 from worker_licenses);
  insert into private.concerns (kind, member_id, detail)
  select 'address_drops', p.user_id, '3 jobs dropped in 30 days after seeing the address' from profiles p
  where p.display_name = 'Walt Jensen' and not exists (select 1 from private.concerns)`);
console.log(`Ready. In the app, set the ZIP code to 48220.
Sign in as demo.customer@example.com to hire, or as demo.marcus.bell@example.com to work.
For the admin console, use demo.owner@example.com.
Codes are not emailed on a local backend. The README says where to read them.`);
