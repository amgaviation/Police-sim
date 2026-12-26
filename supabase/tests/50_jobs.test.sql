begin;
set local search_path = public, extensions;
select plan(162);

-- Ana hires. Ben and Cy work. Dee is unrelated.
create function pg_temp.id(who text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-00000000000' || who)::uuid $$;
create function pg_temp.job(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(who text, level text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(who), 'role', 'authenticated', 'aal', level, 'amr',
    case level when 'aal2' then json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)) end)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_guest() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;
create function pg_temp.as_server() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end $$;
grant execute on function pg_temp.id, pg_temp.job, pg_temp.as_user, pg_temp.as_guest, pg_temp.as_server to public;

insert into auth.users (id, email, phone, phone_confirmed_at)
select pg_temp.id(who), who || '-jobs@example.com', '1555555010' || n, now()
from unnest(array['a', 'b', 'c', 'd']) with ordinality t(who, n);
update accounts set adult_attested_at = now(), terms_version = private.setting_text('terms_version'), work_terms_version = private.setting_text('work_terms_version') where user_id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('c'), pg_temp.id('d'));
update profiles set display_name = case user_id when pg_temp.id('a') then 'Ana Example' when pg_temp.id('b') then 'Ben Example'
  when pg_temp.id('c') then 'Cy Example' else 'Dee Example' end
where user_id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('c'), pg_temp.id('d'));
insert into services (id, category_id, name, tier, trade, pricing, questions) values
  ('t-mow', 'lawn-garden', 'Test mowing work', 1, null, '{fixed,hourly,offers}',
    '[{"id":"size","ask":"How big?","type":"one","options":["Small","Big"]},{"id":"gate","ask":"Is there a gate?","type":"yes_no"},{"id":"else","ask":"What else?","type":"text"}]'),
  ('t-bathe', 'lawn-garden', 'Bathe and diagnose test work', 1, null, '{fixed,offers}', '[]'),
  ('t-home', 'lawn-garden', 'Test home work', 2, null, '{fixed,offers}', '[]'),
  ('t-wire', 'lawn-garden', 'Test wiring work', 3, 'electrical', '{fixed,offers}', '[]');
insert into verifications (user_id, kind, status) values (pg_temp.id('b'), 'identity', 'passed'), (pg_temp.id('c'), 'identity', 'passed');
insert into worker_profiles (user_id, state, zip, radius_miles, status) values
  (pg_temp.id('b'), 'MI', '48220', 15, 'active'), (pg_temp.id('c'), 'MI', '48067', 15, 'active');
insert into worker_services (worker_id, service_id, pricing, rate_cents, instant_book) values
  (pg_temp.id('b'), 't-mow', 'fixed', 4500, true), (pg_temp.id('c'), 't-mow', 'hourly', 3000, false),
  (pg_temp.id('b'), 't-wire', 'fixed', 9000, false);
insert into worker_hours (worker_id, weekday, starts, ends) select pg_temp.id('b'), d, '00:00', '23:59' from generate_series(0, 6) d;
insert into addresses (id, user_id, label, line1, city, state, zip) values
  (pg_temp.job(901), pg_temp.id('a'), 'Home', '1 Test St', 'Ferndale', 'MI', '48220'),
  (pg_temp.job(902), pg_temp.id('a'), 'Mismatch', '1 Test St', 'Ferndale', 'OH', '48220'),
  (pg_temp.job(903), pg_temp.id('d'), 'Dee', '2 Test St', 'Ferndale', 'MI', '48220');

-- A posted job, starting in a window that opens in `ahead` and lasts four hours.
create function pg_temp.post(n int, service text default 't-mow', price int default 4000, pricing text default 'fixed', hours numeric default null,
  first_come boolean default false, ahead interval default '1 day', title text default '', details text default '', invite uuid[] default '{}',
  answers jsonb default '{}', address int default 901) returns text language sql as $$
  select post_job(pg_temp.job(n), service, title, details, answers, pg_temp.job(address), 'Side gate, code 1234', now() + ahead,
    now() + ahead + interval '4 hours', pricing, price, hours, first_come, invite) $$;
create function pg_temp.offer(n int, job int, price int default 4000, ahead interval default '25 hours', hours numeric default null) returns void language sql as $$
  select make_offer(pg_temp.job(n), pg_temp.job(job), price, hours, now() + ahead, 60, 'I can do it') $$;
create function pg_temp.state(n int) returns text language sql security definer as $$ select state from public.jobs where id = pg_temp.job(n) $$;
grant execute on function pg_temp.post, pg_temp.offer, pg_temp.state to public;

-- Plays the payment provider: everything asked for works.
create function pg_temp.settle() returns void language plpgsql security definer as $$
declare o jsonb;
begin
  for i in 1..5 loop
    for o in select claim_money((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key')) loop
      perform finish_money((o ->> 'id')::uuid, jsonb_build_object('done', jsonb_build_object('intent', 'pi_' || (o ->> 'id'),
        'charge', 'ch_' || (o ->> 'id'), 'entry', 'txn_' || (o ->> 'id'), 'cost', 100, 'capture_before', now() + interval '6 days')));
    end loop;
  end loop;
end $$;
grant execute on function pg_temp.settle to public;
insert into cards (user_id, method_ref, fingerprint, brand, last4, exp_month, exp_year, chosen)
select pg_temp.id(who), 'pm_' || who, 'print_' || who, 'visa', '4242', 12, 2030, true from unnest(array['a', 'd']) who;

-- Places
select is((select states from private.zip_place('48220')), '{MI}', 'a ZIP code knows its state');
select isnt((select point from private.zip_place('48222')), null, 'a mailbox ZIP code still has a place');
select is_empty($$ select * from private.zip_place('00000') $$, 'a made-up ZIP code has none');
select is((select array_agg(time_zone order by zip) from private.zips where zip in ('48220', '60601', '80202', '85003', '90012', '96813')),
  '{America/New_York,America/Chicago,America/Denver,America/Phoenix,America/Los_Angeles,Pacific/Honolulu}', 'and its clock');
select is((select time_zone from worker_profiles where user_id = pg_temp.id('b')), 'America/New_York', 'a worker is on the clock of their ZIP code');
select ok((select st_distance(w.location, z.point) between 1600 and 3300 from worker_profiles w, private.zips z
  where w.user_id = pg_temp.id('b') and z.zip = '48220'), 'a worker is not placed at the middle of their ZIP code');
select is(private.miles(st_point(-83, 42)::geography, st_point(-83, 42 + n)::geography), miles, 'distances come in steps')
from (values (0, 2), (0.05, 5), (0.1, 10), (0.45, 40)) t(n, miles);
select throws_ok($$ update worker_profiles set state = 'OH' where user_id = pg_temp.id('b') $$, 'P0001', 'zip_not_in_state',
  'a worker cannot claim a state their ZIP code is not in');

-- Posting
select pg_temp.as_user('a');
select is(pg_temp.post(1), 'open', 'a job opens at once');
select is(pg_temp.post(1), 'open', 'sending it twice');
select is((select time_zone from jobs), 'America/New_York', 'on the clock at its address');
select is((select count(*)::int from jobs), 1, 'makes one job');
select throws_ok($$ select pg_temp.post(1, price => 5000) $$, 'P0001', 'already_sent', 'an edited copy is not taken for the first one');
select throws_ok($$ select pg_temp.post(2, address => 902) $$, 'P0001', 'zip_not_in_state', 'the state must match the ZIP code');
select throws_ok($$ select pg_temp.post(2, address => 903) $$, 'P0001', 'address_required', 'someone else''s address is refused');
select throws_ok($$ select pg_temp.post(2, answers => '{"size":"Enormous"}') $$, 'P0001', 'bad_answer', 'an answer must be one of the choices');
select throws_ok($$ select pg_temp.post(2, ahead => '-1 day') $$, 'P0001', 'bad_time', 'a past time is refused');
select throws_ok($$ select pg_temp.post(2, pricing => 'hourly') $$, 'P0001', 'bad_price', 'hourly work needs hours');
select throws_ok($$ select pg_temp.post(2, pricing => 'per_visit') $$, 'P0001', 'pricing_not_allowed', 'the price type must fit the service');
select pg_temp.post(3, answers => '{"size":"Big","gate":true,"extra":"x"}');
select is((select answers from jobs where id = pg_temp.job(3)), '{"size":"Big","gate":true}', 'only asked questions are kept');
select throws_ok($$ insert into jobs (id) values (pg_temp.job(99)) $$, '42501', null, 'nobody writes a job directly');
select throws_ok($$ update jobs set state = 'completed' $$, '42501', null, 'nobody writes a state directly');
select throws_ok($$ update jobs set price_cents = 500 $$, '42501', null, 'nobody writes a price directly');
select throws_ok($$ select point from jobs $$, '42501', null, 'the map point is never sent');
select throws_ok($$ insert into job_events (job_id, action, actor) values (pg_temp.job(1), 'approve', 'customer') $$, '42501', null, 'nobody writes history');

-- Held work
select pg_temp.as_server();
select is(private.words_tier(said), tier, said) from (values ('get rid of the paint stripper', null), ('fix the stitches on my jacket', null),
  ('bring me some weed killer', null), ('steal my car back', 5), ('diagnose my rash', 5), ('buy me a gun', 5), ('bring a hacksaw', null)) t(said, tier);
select pg_temp.as_user('a');
select is(pg_temp.post(10, service => null, title => 'Move a piano to the porch'), 'held', '"Something else" waits for a person');
select is(pg_temp.post(11, service => null, title => 'Walk my dog on Tuesday', details => 'My dog is friendly'), 'open', 'clear words settle it');
select is((select tier from jobs where id = pg_temp.job(11)), 2::smallint, 'at the tier they call for');
select throws_ok($$ select pg_temp.post(12, service => null, title => 'Get me some weed please') $$, 'P0001', 'not_allowed', 'prohibited work is refused');
select is(pg_temp.post(13, details => 'Also babysit for an hour'), 'held', 'a normal service cannot hide gated work');
select is(pg_temp.post(15, answers => '{"else":"Bring me some weed"}'), 'held', 'or a typed answer');
select is(pg_temp.post(16, service => 't-bathe', details => 'Diagnose the noise, my beat up mower needs fuel injector cleaning. Do not forget the weeds'),
  'open', 'our own service names and everyday words hold nothing up');
select cancel_job(pg_temp.job(16), 'other');
select is(pg_temp.post(14, service => 't-wire'), 'held', 'licensed work waits while its rule is unknown');
select throws_ok($$ select decide_held(pg_temp.job(10), true, 1) $$, '42501', 'not_allowed', 'the customer cannot release it');
select pg_temp.as_server();
insert into private.staff values (pg_temp.id('d'), 'trust');
select pg_temp.as_user('d');
select throws_ok($$ select decide_held(pg_temp.job(10), true, 1) $$, '42501', 'not_allowed', 'staff need a second factor');
select pg_temp.as_user('d', 'aal2');
select throws_ok($$ select decide_held(pg_temp.job(10), true, 3) $$, 'P0001', 'tier_required', 'licensed work needs a trade');
select throws_ok($$ select decide_held(pg_temp.job(14), true) $$, 'P0001', 'license_rule_required', 'staff cannot skip the license rule');
select lives_ok($$ select decide_held(pg_temp.job(10), true, 1) $$, 'staff release a held job');
select is(pg_temp.state(10), 'open', 'and it opens');
select pg_temp.as_server();
select is((select count(*)::int from private.audit_log where action = 'decide_held'), 1, 'the decision is logged');

-- Finding work
select pg_temp.as_user('b');
select is((select count(*)::int from jobs), 0, 'a worker cannot read jobs directly');
select set_eq($$ select id from nearby_jobs() $$, array[pg_temp.job(1), pg_temp.job(3), pg_temp.job(10)], 'a worker sees open work they are cleared for');
select is((select customer_name from job_brief(pg_temp.job(1))), 'Ana', 'with a first name only');
select is_empty($$ select 1 from job_addresses $$, 'and no address');
select throws_ok($$ select * from job_address(pg_temp.job(1)) $$, '42501', 'not_your_job', 'even when asked for');
select is_empty($$ select 1 from job_brief(pg_temp.job(11)) $$, 'in-home work is hidden without a background check');
select pg_temp.as_user('d');
select is_empty($$ select 1 from nearby_jobs() $$, 'someone who is not a worker sees none');
select is_empty($$ select 1 from job_brief(pg_temp.job(1)) $$, 'nor any one job');
select is((select count(*)::int from jobs) + (select count(*)::int from job_events) + (select count(*)::int from job_addresses), 0,
  'an unrelated member reads no job, history, or address');

-- Offers
select throws_ok($$ select pg_temp.offer(101, 1) $$, 'P0001', 'job_gone', 'someone unchecked cannot offer');
select pg_temp.as_user('a');
select throws_ok($$ select pg_temp.offer(101, 1) $$, 'P0001', 'job_gone', 'nobody offers on their own job');
select pg_temp.as_user('b');
select throws_ok($$ select pg_temp.offer(101, 11) $$, 'P0001', 'job_gone', 'a missing check blocks the offer');
select throws_ok($$ select pg_temp.offer(101, 14) $$, 'P0001', 'job_gone', 'a missing license rule blocks the offer');
select throws_ok($$ select pg_temp.offer(101, 1, ahead => '3 days') $$, 'P0001', 'time_not_in_window', 'the time must suit the customer');
select lives_ok($$ select pg_temp.offer(101, 1, 4200) $$, 'a cleared worker offers');
select lives_ok($$ select pg_temp.offer(101, 1, 4200) $$, 'sending it twice is fine');
select throws_ok($$ select pg_temp.offer(101, 1, 4100) $$, 'P0001', 'already_sent', 'an edited copy is not');
select lives_ok($$ select pg_temp.offer(102, 1, 4100) $$, 'and changes their mind');
select is((select name from names(array[pg_temp.id('a')])), 'Ana', 'a worker with an offer gets a first name');
select is((select string_agg(state, ',' order by id) from offers), 'withdrawn,sent', 'only the latest offer stands');
select pg_temp.as_user('c');
select pg_temp.offer(103, 1, 3900);
select is((select count(*)::int from offers), 1, 'a worker never sees other offers');
select throws_ok($$ select accept_offer(pg_temp.job(103), 3900) $$, '42501', 'not_your_job', 'a worker cannot accept their own offer');
select throws_ok($$ select withdraw_offer(pg_temp.job(102)) $$, 'P0001', 'not_possible_now', 'or withdraw someone else''s');
select throws_ok($$ insert into offers (id) values (gen_random_uuid()) $$, '42501', null, 'offers cannot be written directly');

-- Chat before booking
select lives_ok($$ select send_message(pg_temp.job(201), pg_temp.job(1), pg_temp.id('c'), 'Is the gate wide?') $$, 'a worker with an offer can write');
select is((select count(*)::int from messages), 1, 'and read it');
select throws_ok($$ select send_message(pg_temp.job(202), pg_temp.job(1), pg_temp.id('b'), 'Hi') $$, '42501', 'not_your_job', 'not into another conversation');
select pg_temp.as_user('b');
select is((select count(*)::int from messages), 0, 'another worker cannot read it');
select is((select count(*)::int from threads), 1, 'and sees only their own conversation');
select pg_temp.as_user('d');
select is((select count(*)::int from messages) + (select count(*)::int from threads) + (select count(*)::int from offers), 0,
  'an unrelated member reads no chat or offer');
select is_empty($$ select 1 from names(array[pg_temp.id('a')]) $$, 'or a customer''s name');

-- Booking
select throws_ok($$ select accept_offer(pg_temp.job(102), 4100) $$, '42501', 'not_your_job', 'someone else cannot accept');
select pg_temp.as_user('a');
select is((select count(*)::int from offers where state = 'sent'), 2, 'the customer compares both offers');
select throws_ok($$ select accept_offer(pg_temp.job(102), 100) $$, 'P0001', 'price_changed', 'the price must be the one shown');
select lives_ok($$ select accept_offer(pg_temp.job(102), 4100) $$, 'the customer accepts');
select throws_ok($$ select accept_offer(pg_temp.job(103), 3900) $$, 'P0001', 'offer_gone', 'a second worker cannot be booked');
select pg_temp.as_user('c');
select throws_ok($$ select send_message(pg_temp.job(203), pg_temp.job(1), pg_temp.id('c'), 'Hello?') $$, 'P0001', 'chat_closed', 'the other worker''s chat closes');
select is_empty($$ select 1 from job_events $$, 'and they cannot read the job''s history');
select pg_temp.as_user('b');
select is((select line1 from job_address(pg_temp.job(1))), '1 Test St', 'the booked worker sees the address');
select is((select name from names(array[pg_temp.id('a')])), 'Ana Example', 'and the full name');
select pg_temp.offer(104, 3, 4000);
select pg_temp.as_user('a');
select throws_ok($$ select accept_offer(pg_temp.job(104), 4000) $$, 'P0001', 'worker_busy', 'one worker cannot be booked twice at once');

-- Dropping out
select pg_temp.as_user('b');
select throws_ok($$ select approve_job(pg_temp.job(1)) $$, '42501', 'not_your_job', 'a worker cannot approve their own work');
select throws_ok($$ select head_out(pg_temp.job(1)) $$, 'P0001', 'too_early', 'nobody heads out a day early');
select pg_temp.as_user('a');
select throws_ok($$ select cancel_job(pg_temp.job(1), 'no_show') $$, 'P0001', 'too_early', 'a no-show needs the time to pass');
select pg_temp.as_user('b');
select pg_temp.as_server();
create temp table kept as select id, starts_at, ends_at, earliest from jobs where id = pg_temp.job(1);
update jobs set earliest = now() - interval '1 hour', starts_at = now() - interval '20 minutes', ends_at = now() + interval '40 minutes' where id = pg_temp.job(1);
select pg_temp.as_user('b');
select throws_ok($$ select cancel_job(pg_temp.job(1), 'no_show') $$, 'P0001', 'head_out_first', 'or a worker who set out');
select pg_temp.settle();
select head_out(pg_temp.job(1));
select throws_ok($$ select cancel_job(pg_temp.job(1), 'no_show') $$, 'P0001', 'too_early', 'and then waited');
select pg_temp.as_server();
update jobs j set earliest = k.earliest, starts_at = k.starts_at, ends_at = k.ends_at, state = 'booked' from kept k where k.id = j.id;
select pg_temp.as_user('b');
select lives_ok($$ select cancel_job(pg_temp.job(1), 'unwell') $$, 'a worker drops out');
select is(pg_temp.state(1), 'open', 'and the posted job opens again');
select is_empty($$ select 1 from jobs where id = pg_temp.job(1) $$, 'without them on it');
select throws_ok($$ select * from job_address(pg_temp.job(1)) $$, '42501', 'not_your_job', 'or the address');
select pg_temp.as_user('a');
select is((select price_cents from jobs where id = pg_temp.job(1)), 4000, 'at the price first offered');
select lives_ok($$ select cancel_job(pg_temp.job(1), 'changed_mind') $$, 'the customer withdraws it');

-- Taking a job without an offer
select pg_temp.post(20, first_come => true, ahead => '5 days');
select pg_temp.as_user('b');
select throws_ok($$ select take_job(pg_temp.job(3), now() + interval '25 hours', 4000) $$, 'P0001', 'job_gone', 'only jobs marked for it can be taken');
select throws_ok($$ select take_job(pg_temp.job(20), now() + interval '121 hours', 9000) $$, 'P0001', 'price_changed', 'at the price shown');
select lives_ok($$ select take_job(pg_temp.job(20), now() + interval '121 hours', 4000) $$, 'the first cleared worker takes it');
select is((select line1 from job_address(pg_temp.job(20))), null, 'the address waits until shortly before the start');
select pg_temp.as_user('c');
select throws_ok($$ select take_job(pg_temp.job(20), now() + interval '121 hours', 4000) $$, 'P0001', 'job_gone', 'the second is too late');
select pg_temp.as_server();
insert into private.address_views (job_id, worker_id, dropped_at) select pg_temp.job(n), pg_temp.id('c'), now() from unnest(array[1, 3, 10]) n;
select pg_temp.as_user('a');
select pg_temp.post(21, first_come => true, ahead => '6 days');
select pg_temp.as_user('c');
select throws_ok($$ select take_job(pg_temp.job(21), now() + interval '145 hours', 4000) $$, 'P0001', 'too_many_drops', 'collecting addresses is limited');

-- Booking a person directly, then doing the job
select pg_temp.as_user('a');
create function pg_temp.book(n int, worker text, start timestamptz, total int, hours numeric default null) returns void language sql as $$
  select book_worker(pg_temp.job(n), pg_temp.id(worker), 't-mow', '', '{}', pg_temp.job(901), null, start, hours, total) $$;
grant execute on function pg_temp.book to public;
select throws_ok($$ select pg_temp.book(30, 'c', now() + interval '2 hours', 3000, 1) $$, 'P0001', 'worker_unavailable', 'only people who allow it are booked at once');
select throws_ok($$ select pg_temp.book(30, 'b', now() + interval '1 hour', 100) $$, 'P0001', 'price_changed', 'at their price');
select isnt_empty($$ select * from open_times(pg_temp.id('b'), 60, (now() at time zone 'America/New_York')::date) $$, 'open times are listed');
select pg_temp.as_server();
-- Keeps this clear of midnight, which the worker's hours do not cross.
update worker_profiles set time_zone = case when extract(hour from now() at time zone 'America/New_York') between 1 and 19
  then 'America/New_York' else 'Asia/Tokyo' end where user_id = pg_temp.id('b');
select pg_temp.as_user('a');
select lives_ok($$ select pg_temp.book(30, 'b', now() + interval '1 hour', 4500) $$, 'an instant booking works');
select is(pg_temp.state(30), 'booked', 'and is booked');
select pg_temp.as_user('b');
select pg_temp.settle();
select lives_ok($$ select head_out(pg_temp.job(30)) $$, 'on the way');
select throws_ok($$ select submit_job(pg_temp.job(30)) $$, 'P0001', 'not_possible_now', 'steps cannot be skipped');
select lives_ok($$ select start_job(pg_temp.job(30)) $$, 'started');
select lives_ok($$ select add_photo(pg_temp.job(301), pg_temp.job(30), 'after') $$, 'a worker adds a photo');
select lives_ok($$ select submit_job(pg_temp.job(30), 'All done') $$, 'submitted');
select throws_ok($$ select add_photo(pg_temp.job(302), pg_temp.job(30), 'job') $$, '42501', 'not_your_job', 'a worker cannot add the customer''s photos');
select pg_temp.as_user('a');
select is((select count(*)::int from job_photos), 0, 'nobody else sees a photo before it is cleaned');
select pg_temp.as_server();
-- Finished before it was due to begin, and booked again for the same time.
insert into jobs (id, customer_id, worker_id, service_id, title, state, tier, pricing, price_cents, earliest, latest, starts_at, ends_at, city, in_state, zip, point,
  time_zone, booked_by, sent_hash)
select pg_temp.job(31), customer_id, worker_id, service_id, title, 'booked', tier, pricing, price_cents, earliest, latest, starts_at, starts_at + interval '1 hour',
  city, in_state, zip, point, time_zone, booked_by, 'x' from jobs where id = pg_temp.job(30);
select pg_temp.as_user('a');
select throws_ok($$ select request_fix(pg_temp.job(30), '') $$, 'P0001', 'note_required', 'a fix needs a reason');
select lives_ok($$ select request_fix(pg_temp.job(30), 'The left edge was missed') $$, 'the customer asks for a fix');
select pg_temp.as_user('b');
select submit_job(pg_temp.job(30));
select throws_ok($$ select leave_review(pg_temp.job(30), 5, '') $$, 'P0001', 'not_possible_now', 'no review before it is finished');
select pg_temp.as_user('a');
select lives_ok($$ select approve_job(pg_temp.job(30)) $$, 'the customer approves');
select lives_ok($$ select leave_review(pg_temp.job(30), 2, 'Missed a spot') $$, 'the customer reviews');
select pg_temp.as_user('b');
select is((select count(*)::int from job_reviews(pg_temp.job(30))), 0, 'the worker cannot see it yet');
select is((select count(*)::int from reviews where subject_id = pg_temp.id('b')), 0, 'by any route');
select pg_temp.as_guest();
select is((select count(*)::int from reviews where subject_id = pg_temp.id('b')), 0, 'nor can the public');
select pg_temp.as_user('b');
select leave_review(pg_temp.job(30), 5, 'Clear instructions');
select pg_temp.as_guest();
select is((select stars::int from reviews where subject_id = pg_temp.id('b')), 2, 'a low review shows once both are in');
select is((select reviews from find_workers('48220', 't-mow') where worker_id = pg_temp.id('b')), 1, 'and counts');
select throws_ok($$ select author_id from reviews $$, '42501', null, 'the public never sees who wrote it');
select pg_temp.as_user('d');
select throws_ok($$ select job_id from reviews $$, '42501', null, 'nor do other members see which job it was');
select is_empty($$ select 1 from job_reviews(pg_temp.job(30)) $$, 'or ask by job');
select pg_temp.as_user('b');
select results_eq($$ select mine, stars from job_reviews(pg_temp.job(30)) order by mine $$, $$ values (false, 2), (true, 5) $$, 'the two on the job see both');
select pg_temp.as_server();
update job_photos set ready = true, added_by = pg_temp.id('a') where id = pg_temp.job(301);
select pg_temp.as_user('b');
select is((select count(*)::int from job_photos), 1, 'a worker keeps a job''s photos for a while');
select pg_temp.as_server();
update jobs set state_since = now() - interval '30 days' where id = pg_temp.job(30);
select pg_temp.as_user('b');
select is((select count(*)::int from job_photos), 0, 'and not for good');
select pg_temp.as_guest();

-- Public pages
select results_eq($$ select name, stars, reviews, id_checked, background_checked, accepting from worker_page(pg_temp.id('b'), '48220') $$,
  $$ values ('Ben Example', 2.0, 1, true, false, true) $$, 'anyone can read a worker''s page');
select pg_temp.as_server();
update verifications set expires_at = now() - interval '1 day' where user_id = pg_temp.id('b');
select results_eq($$ select id_checked, accepting from worker_page(pg_temp.id('b')) $$, $$ values (false, false) $$, 'which says when an ID check has run out');
update verifications set expires_at = null where user_id = pg_temp.id('b');
select pg_temp.as_guest();
select is(zip_zone('60601'), 'America/Chicago', 'and any ZIP code''s clock');
select is((select miles from worker_page(pg_temp.id('b'))), null, 'without a ZIP code there is no distance');
select is_empty($$ select 1 from worker_page(pg_temp.id('a')) $$, 'someone who is not a worker has no page');
select is(zip_states('48220'), '{MI}', 'a ZIP code gives its state');
select is(not_offered_yet('babysitter'), 'Childcare', 'work we know but have switched off is named');
select is(not_offered_yet('mow my lawn'), null, 'work on offer is not');

-- Blocking
select pg_temp.as_user('a');
select throws_ok($$ insert into blocks (blocked_id) values (pg_temp.id('b')) $$, '42501', null, 'blocking goes through the server');
select pg_temp.post(40, ahead => '8 days', invite => array[pg_temp.id('b'), pg_temp.id('d')]);
select is((select array_agg(worker_id) from job_invites where job_id = pg_temp.job(40)), array[pg_temp.id('b')], 'only someone who can take the job is asked');
select lives_ok($$ select block_member(pg_temp.id('b')) $$, 'one member blocks another');
select is(pg_temp.state(31) || ',' || pg_temp.state(20), 'cancelled,cancelled', 'which ends what they had booked');
select is((select count(*)::int from job_invites) + (select count(*)::int from offers where state = 'sent' and worker_id = pg_temp.id('b')), 0,
  'and what they had asked or offered');
select is_empty($$ select 1 from find_workers('48220') where worker_id = pg_temp.id('b') $$, 'a blocked worker is not found');
select is_empty($$ select 1 from worker_page(pg_temp.id('b')) $$, 'and their page is gone for the person who blocked them');
select pg_temp.as_user('b');
select is((select count(*)::int from blocks), 0, 'and is not told');
select throws_ok($$ select * from job_address(pg_temp.job(20)) $$, '42501', 'not_your_job', 'and loses the address');
select throws_ok($$ select pg_temp.offer(105, 3) $$, 'P0001', 'job_gone', 'and cannot offer');
select is_empty($$ select 1 from job_brief(pg_temp.job(3)) $$, 'and cannot see their jobs');

-- Time passing
select pg_temp.as_server();
update jobs set earliest = now() - interval '2 days', latest = now() - interval '1 day' where id = pg_temp.job(3);
update jobs set state = 'submitted', submitted_at = now() - interval '49 hours' where id = pg_temp.job(20);
update jobs set worker_id = pg_temp.id('c') where id = pg_temp.job(20);
select private.advance_jobs();
select is(pg_temp.state(3) || ',' || pg_temp.state(20), 'expired,completed', 'old posts expire and quiet approvals go through');

-- Work someone can't take never crowds out the work they can
select pg_temp.as_server();
delete from blocks;
insert into jobs (id, customer_id, service_id, title, state, tier, pricing, price_cents, earliest, latest, city, in_state, zip, point, time_zone, sent_hash)
select gen_random_uuid(), pg_temp.id('a'), null, 'Something odd', 'open', 3, 'fixed', 4000, now(), now() + interval '30 minutes', 'Ferndale', 'MI', '48220', z.point, z.time_zone, 'x'
from private.zips z, generate_series(1, 200) where z.zip = '48220';
update jobs set state = 'cancelled' where state = 'open' and tier <> 3;
insert into jobs (id, customer_id, service_id, title, state, tier, pricing, price_cents, earliest, latest, city, in_state, zip, point, time_zone, sent_hash)
select pg_temp.job(990), pg_temp.id('a'), 't-mow', 'Test mowing', 'open', 1, 'fixed', 4000, now(), now() + interval '2 days', 'Ferndale', 'MI', '48220', z.point, z.time_zone, 'x' from private.zips z where z.zip = '48220';
select pg_temp.as_user('b');
select results_eq($$ select id from nearby_jobs() $$, $$ values (pg_temp.job(990)) $$, 'two hundred jobs they may not take do not hide the one they may');
select pg_temp.as_server();
-- Where we work at all
select pg_temp.as_server();
insert into jobs (id, customer_id, worker_id, service_id, title, state, tier, pricing, price_cents, earliest, latest, starts_at, ends_at, booked_by, city, in_state, zip, point, time_zone, sent_hash)
select pg_temp.job(991), pg_temp.id('a'), pg_temp.id('b'), 't-mow', 'Test mowing', 'booked', 1, 'fixed', 4000, now(), now() + interval '2 days', now() + interval '40 days', now() + interval '41 days', 'offer', 'Ferndale', 'MI', '48220', z.point, z.time_zone, 'x' from private.zips z where z.zip = '48220';
update feature_flags set enabled = false where key = 'service-area';
select pg_temp.as_user('a');
select throws_ok($$ select pg_temp.post(992, service => null, title => 'Clean my kitchen', details => 'All of it') $$, 'P0001', 'not_offered_here', 'closed means closed, for work in your own words too');
select throws_ok($$ select pg_temp.post(993) $$, 'P0001', 'not_offered_here', 'and for the rest');
select pg_temp.as_server();
select ok(private.may_do(pg_temp.id('b'), j), 'but a job that is booked goes on') from jobs j where id = pg_temp.job(991);
select ok(not private.may_do(pg_temp.id('b'), j), 'and an open one does not') from jobs j where id = pg_temp.job(990);
insert into feature_flags (key, state, zip, enabled) values ('service-area', 'MI', '48220', true);
select pg_temp.as_user('a');
select lives_ok($$ select pg_temp.post(993) $$, 'one ZIP code can open by itself');
select pg_temp.as_server();
select * from finish();
rollback;
