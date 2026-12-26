-- 100,000 jobs, 5,000 workers, and 20,000 customers, all made up. A fifth of them live around one ZIP code, the way a busy city would.
-- Only scripts/load.ts runs this, on a local database. Afterwards: pnpm db:reset
\set ON_ERROR_STOP on
begin;
-- Rows go in as they would look after the fact, without the notices and checks that come with doing it for real.
set local session_replication_role = replica;
set local client_min_messages = warning;
create function pg_temp.person(n bigint) returns uuid language sql immutable as $$ select ('10ad0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.job(n bigint) returns uuid language sql immutable as $$ select ('10ad0000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;
-- The same answer every time, spread like a dice roll.
create function pg_temp.pick(n bigint, salt int, sides int) returns int language sql immutable as $$ select (abs(hashint8(n * 7919 + salt)::bigint) % sides)::int $$;

create temp table metros as select row_number() over () - 1 as m, z as zip from unnest(array['48220','90012','10001','60607','77002','85004','19103','78205','92101','75201',
  '95113','78701','32202','43215','28202','46204','98101','80202','20001','02108','37203','73102','79901','97204','89101','40202','21202','53202','87102','30303']) z;
create temp table near_metro as
  select m.m, z.zip, z.states[1] as state, z.point, z.time_zone, row_number() over (partition by m.m order by z.zip) - 1 as k, count(*) over (partition by m.m) as of
  from metros m join private.zips c on c.zip = m.zip join private.zips z on extensions.st_dwithin(z.point, c.point, 30000);
create index on near_metro (m, k);
create temp table work as select id, name, tier, row_number() over (order by id) - 1 as k from
  (select s.id, s.name, s.tier from public.services s where s.enabled and s.trade is null and s.tier <= 2 and 'fixed' = any (s.pricing) and private.offered_at(s.id, 'MI', '48220') order by md5(s.id) limit 40) x;
create temp table people as select n, pg_temp.person(n) as id, n <= 5000 as works, z.zip, z.state, z.point, z.time_zone, z.m from generate_series(1, 25000) n
  join metros m on m.m = case when n % 5 = 0 then 0 else pg_temp.pick(n, 1, 30) end
  join near_metro z on z.m = m.m and z.k = pg_temp.pick(n, 2, z.of::int);
create index on people (n);
analyze people; analyze near_metro;

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, phone, phone_confirmed_at, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
  select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', 'load.' || n || '@example.com', now(), '1555' || lpad(n::text, 7, '0'), now(), now() - n % 400 * interval '1 day', now(), '', '', '', '' from people;
insert into public.accounts (user_id, adult_attested_at, terms_version, work_terms_version, created_at)
  select id, now(), private.setting_text('terms_version'), private.setting_text('work_terms_version'), now() - n % 400 * interval '1 day' from people;
insert into public.profiles (user_id, display_name)
  select id, (array['Ana','Ben','Cy','Dee','Eli','Fay','Gus','Hal','Ivy','Jo','Kai','Lee','Mia','Ned','Ola','Pam','Quinn','Ray','Sky','Tom'])[pg_temp.pick(n, 3, 20) + 1] || ' '
    || (array['Abbott','Barnes','Castillo','Dunn','Ellis','Foster','Garza','Hughes','Ito','Jensen','Khan','Lopez','Meyer','Novak','Owens','Patel','Reyes','Stone','Tran','Vance'])[pg_temp.pick(n, 4, 20) + 1] from people;
insert into public.cards (id, user_id, method_ref, fingerprint, brand, last4, exp_month, exp_year, chosen, added_at)
  select id, id, 'pm_load_' || n, 'fp_load_' || n, 'visa', '4242', 1, 2040, true, now() - interval '30 days' from people where not works;
insert into public.addresses (id, user_id, label, line1, city, state, zip) select id, id, 'Home', n || ' Example St', 'Town', state, zip from people where not works;
insert into public.verifications (user_id, kind, status) select id, k, 'passed' from people, unnest(array['identity', 'background']) k where works;
insert into public.worker_profiles (user_id, about, state, zip, radius_miles, status, location, time_zone)
  select id, 'I do good work and clean up after.', state, zip, 10 + n % 4 * 5, 'active', point, time_zone from people where works;
insert into public.worker_hours (worker_id, weekday, starts, ends) select id, d, '08:00', '19:00' from people, generate_series(0, 6) d where works;
insert into public.worker_services (worker_id, service_id, pricing, rate_cents, instant_book, qualified_until, minutes)
  select p.id, w.id, 'fixed', 3000 + pg_temp.pick(p.n, 5, 60) * 100, p.n % 2 = 0, 'infinity', 60 from people p join work w on (w.k - p.n) % 40 in (0, 3, 7, 12, 20, -37, -33, -28, -20) where p.works;

-- A job in a hundred parts: 15 open, 5 booked, 5 called off, 75 done over the last year.
create temp table made as
  select g.n, pg_temp.job(g.n) as id, c.id as customer, c.zip, c.state as in_state, c.point, c.time_zone, w.id as service, w.name, w.tier,
    case when g.n % 100 < 15 then 'open' when g.n % 100 < 20 then 'booked' when g.n % 100 < 25 then 'cancelled' else 'completed' end as state,
    -- One worker and one customer have a very long history.
    case when g.n % 100 < 15 then null when g.n % 100 < 20 then pg_temp.person(g.n / 100 * 5 + g.n % 100 - 14) when g.n % 25 = 24 and g.n < 75000 then pg_temp.person(5) else pg_temp.person(1 + pg_temp.pick(g.n, 6, 5000)) end as worker,
    case when g.n % 100 < 20 then now() - pg_temp.pick(g.n, 7, 5000) * interval '1 minute' else now() - interval '5 days' - pg_temp.pick(g.n, 7, 520000) * interval '1 minute' end as at
  from generate_series(0, 99999) g (n)
  join people c on c.n = case when g.n % 100 = 99 then 5005 else 5001 + pg_temp.pick(g.n, 8, 20000) end
  join work w on w.k = pg_temp.pick(g.n, 9, 40);
insert into public.jobs (id, customer_id, worker_id, service_id, title, details, state, tier, pricing, price_cents, commission_bps, earliest, latest, starts_at, ends_at,
    city, in_state, zip, point, time_zone, sent_hash, booked_by, created_at, booked_at, submitted_at, completed_at, state_since)
  select id, customer, worker, service, left(name, 80), 'The gate is open. Call out when you get here.', state, tier, 'fixed', 5000 + pg_temp.pick(n, 10, 100) * 100, 1500,
    case state when 'open' then now() + pg_temp.pick(n, 11, 9000) * interval '1 minute' when 'booked' then now() + interval '3 days' else at end,
    case state when 'open' then now() + interval '6 hours' + pg_temp.pick(n, 11, 9000) * interval '1 minute' when 'booked' then now() + interval '3 days' else at end,
    case when state <> 'open' then case state when 'booked' then now() + interval '3 days' else at end end,
    case when state <> 'open' then case state when 'booked' then now() + interval '3 days' else at end + interval '1 hour' end,
    'Town', in_state, zip, point, time_zone, 'load', case when state <> 'open' then 'offer' end, at, case when state <> 'open' then at end,
    case state when 'completed' then at + interval '1 hour' end, case state when 'completed' then at + interval '2 hours' end, at from made;
insert into public.job_addresses (job_id, line1) select id, n || ' Example St' from made;
insert into public.job_events (job_id, at, action, actor, actor_id, worker_id)
  select id, at, a, 'customer', customer, worker from made, unnest(array['post', 'accept', 'start', 'submit', 'approve']) a where state = 'completed' or a = 'post';
insert into public.offers (id, job_id, worker_id, price_cents, starts_at, minutes, message, state, sent_at)
  select gen_random_uuid(), id, pg_temp.person(1 + (pg_temp.pick(n, 12, 5000) + k) % 5000), 5000, at + interval '1 day', 60, 'I can do that.', case state when 'open' then 'sent' else 'lapsed' end, at + interval '1 hour' from made, generate_series(0, 1) k;
insert into public.threads (job_id, worker_id, customer_id, last_at, last_body, last_from) select id, worker, customer, at, 'Thanks!', customer from made where worker is not null;
insert into public.messages (id, job_id, worker_id, sender_id, body, sent_at)
  select gen_random_uuid(), id, worker, case when k % 2 = 0 then customer else worker end, 'See you then.', at + k * interval '1 minute' from made, generate_series(1, 4) k where worker is not null;
insert into public.reviews (job_id, author_id, subject_id, of_worker, stars, body, written_at, shown_at)
  select id, customer, worker, true, 3 + pg_temp.pick(n, 13, 3), 'Good work.', at, at from made where state = 'completed'
  union all select id, worker, customer, false, 5, 'Easy to work with.', at, at from made where state = 'completed';
insert into public.job_parts (id, job_id, kind, title, cents, starts_at, state, submitted_at, approved_at)
  select id, id, 'whole', left(name, 80), 5000, at, 'approved', at, at from made where state = 'completed';
insert into public.payments (id, job_id, part_id, kind, customer_id, worker_id, cents, commission_bps, goal, state, authorize_at, card_id, intent_ref, charge_ref, paid_at, created_at)
  select id, id, id, 'work', customer, worker, 5000, 1500, 'capture', 'captured', at, customer, 'pi_load_' || n, 'ch_load_' || n, at, at from made where state = 'completed';
insert into public.earnings (payment_id, job_id, worker_id, kind, title, gross_cents, commission_cents, net_cents, sent_cents, state, available_at, earned_at, sent_at, transfer_ref)
  select id, id, worker, 'work', left(name, 80), 5000, 750, 4250, 4250, 'sent', at, at, at, 'tr_load_' || n from made where state = 'completed';
insert into private.ledger_txns (at, kind, source, payment_id, provider_ref) select at, 'capture', 'load:' || n, id, 'txn_load_' || n from made where state = 'completed';
insert into private.ledger_entries (txn_id, account, cents) select t.id, x.account, x.cents from private.ledger_txns t,
  (values ('processor', 4825), ('processing_costs', 175), ('commission', -750), ('held', -4250)) x (account, cents) where t.source like 'load:%';
insert into private.standings (member_id, of_worker, stars, reviews)
  select subject_id, of_worker, sum(stars), count(*) from public.reviews group by 1, 2 on conflict do nothing;
-- A third of the workers have a phone that can be reached.
insert into auth.sessions (id, user_id, created_at, updated_at) select id, id, now(), now() from people where works and n % 3 = 0;
insert into private.push_tokens (token, user_id, session_id, platform) select 'ExponentPushToken[load-' || n || ']', id, id, 'ios' from people where works and n % 3 = 0;
insert into public.notices (user_id, at, title, body, link) select id, now() - k * interval '1 day', 'Mow a lawn', 'Someone offered $50.', '/job/' || pg_temp.job(n) from people, generate_series(1, 10) k;

-- 2,000 repeating plans, and 1,000 that wait for snow in the busy city.
insert into public.plans (id, customer_id, service_id, title, address_id, zip, time_zone, pricing, price_cents, fee_cents, minutes, first_come, kind, every_weeks, weekdays, first_day, from_time, to_time, state, sent_hash)
  select pg_temp.job(200000 + p.n), p.id, w.id, left(w.name, 80), p.id, p.zip, p.time_zone, 'fixed', 5000, 0, 60, true, 'repeat', 1, array[extract(dow from now() + interval '3 days')::smallint], current_date, '09:00', '12:00', 'on', 'load'
  from people p join work w on w.k = p.n % 40 where p.n between 10001 and 12000;
insert into public.plans (id, customer_id, service_id, title, address_id, zip, time_zone, pricing, price_cents, fee_cents, minutes, first_come, kind, weather, amount, monthly_limit, finish_hours, state, sent_hash)
  select pg_temp.job(200000 + p.n), p.id, s.id, left(s.name, 80), p.id, '48220', 'America/New_York', 'fixed', 5000, 0, 60, true, 'weather', 'snow', 2, 4, 8, 'on', 'load'
  from people p join public.services s on s.id = 'plow-driveway' where p.n between 12001 and 13000;
insert into private.weather_places (zip) values ('48220') on conflict do nothing;
commit;
-- They would have been looked at all along, not all at this moment.
update public.plans set ran_at = now() - random() * interval '30 minutes' where sent_hash = 'load' and kind = 'repeat';
set client_min_messages = error;
vacuum analyze;
