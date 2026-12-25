begin;
set local search_path = public, extensions;
select no_plan();

-- Ana hires. Ben and Cy work. Dee is new.
create function pg_temp.id(who text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000008' || case who when 'a' then '01' when 'b' then '02' when 'c' then '03' else '04' end)::uuid $$;
create function pg_temp.n(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(who), 'role', 'authenticated', 'aal', 'aal1', 'session_id', pg_temp.id(who))::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_server() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'service_role', true);
end $$;

insert into auth.users (id, email, phone, phone_confirmed_at)
select pg_temp.id(who), who || '-plans@example.com', '1555555080' || n, now() from unnest(array['a', 'b', 'c', 'd']) with ordinality t(who, n);
insert into auth.sessions (id, user_id) select pg_temp.id(who), pg_temp.id(who) from unnest(array['a', 'b', 'c']) who;
update accounts set adult_attested_at = now(), terms_version = private.setting_text('terms_version'), work_terms_version = private.setting_text('work_terms_version')
where user_id in (select pg_temp.id(w) from unnest(array['a', 'b', 'c', 'd']) w);
update profiles p set display_name = n.name from (values ('a', 'Ana Example'), ('b', 'Ben Example'), ('c', 'Cy Example'), ('d', 'Dee Example')) n (who, name) where p.user_id = pg_temp.id(n.who);
insert into services (id, category_id, name, tier, pricing, questions) values ('t-plow', 'snow-ice', 'Test plowing', 1, '{fixed,hourly,offers}', '[]'), ('t-tutor', 'tutoring', 'Test tutoring', 1, '{fixed}', '[]');
insert into verifications (user_id, kind, status) values (pg_temp.id('b'), 'identity', 'passed'), (pg_temp.id('c'), 'identity', 'passed');
insert into worker_profiles (user_id, state, zip, radius_miles, status) values (pg_temp.id('b'), 'MI', '48220', 15, 'active'), (pg_temp.id('c'), 'MI', '48220', 15, 'active');
insert into worker_services (worker_id, service_id, pricing, rate_cents, minutes) values (pg_temp.id('b'), 't-plow', 'fixed', 4000, 60), (pg_temp.id('c'), 't-plow', 'fixed', 4000, 60);
insert into addresses (id, user_id, label, line1, city, state, zip) values (pg_temp.n(1), pg_temp.id('a'), 'Home', '1 Test St', 'Ferndale', 'MI', '48220'), (pg_temp.n(2), pg_temp.id('d'), 'Home', '2 Test St', 'Ferndale', 'MI', '48220');
insert into cards (user_id, method_ref, fingerprint, brand, last4, exp_month, exp_year, chosen) values (pg_temp.id('a'), 'pm_plans_a', 'fp_plans_a', 'visa', '4242', 1, 2040, true);
insert into private.payers values (pg_temp.id('a'), 'cus_plans_a');

create function pg_temp.plan(new int, worker text default null, backup boolean default false, terms jsonb default null, kind text default 'repeat', service text default 't-plow', seen int default 4000,
  first_come boolean default true) returns text language sql as $$
  select make_plan(pg_temp.n(new), service, 'By the side door', '{}', pg_temp.n(1), 'Gate code 1234', 'fixed', 4000, null, first_come, backup, case when worker is not null then pg_temp.id(worker) end, kind,
    coalesce(terms, case kind when 'repeat' then jsonb_build_object('every_weeks', 1, 'weekdays', jsonb_build_array(extract(dow from now() at time zone 'America/New_York' + interval '2 days')),
      'first_day', (now() at time zone 'America/New_York')::date, 'from_time', '09:00', 'to_time', '09:00')
      else '{"weather":"snow","amount":2,"monthly_limit":2,"finish_hours":8}' end), seen)
$$;
grant execute on all functions in schema pg_temp to public;
create function pg_temp.told(who text) returns text language sql security definer as $$ select n.body from public.notices n where n.user_id = pg_temp.id(who) order by n.id desc limit 1 $$;
create function pg_temp.pushed(who text) returns int language sql security definer as $$ select count(*)::int from private.outbox o where o.recipient = 'token-of-' || who || '-phone' $$;
grant execute on function pg_temp.told, pg_temp.pushed to public;

create function pg_temp.sky(inches numeric, starts interval, hours int, issued interval default '1 hour') returns void language sql security definer as $$
  select public.note_weather('48220', 'grid', now() - issued, (select jsonb_agg(jsonb_build_object('weather', 'snow', 'hour', date_trunc('hour', now()) + starts + make_interval(hours => h), 'value', round(inches / hours, 3)))
    from generate_series(0, hours - 1) h));
  select private.watch_storms(1000);
$$;
delete from private.weather_places;

-- Notifications ----------------------------------------------------------------------------------
select pg_temp.as_user('b');
select save_push_token('token-of-b-phone', 'ios');
select pg_temp.as_user('c');
select save_push_token('token-of-c-phone', 'android');
insert into notice_prefs (nearby) values (false);
select is_empty($$ select * from notice_prefs where user_id <> pg_temp.id('c') $$, 'choices are private');
select throws_ok($$ insert into notice_prefs (user_id, jobs) values (pg_temp.id('b'), false) $$, '42501', null, 'nobody chooses for someone else');
select throws_ok($$ insert into notices (user_id, title, body, link) values (pg_temp.id('b'), 'x', 'x', '/x') $$, '42501', null, 'members cannot write notices');
select throws_ok($$ select private.notify(pg_temp.id('b'), 'jobs', 'x', 'x', '/x') $$, '42501', null, 'or send any');
select throws_ok($$ select * from private.push_tokens $$, '42501', null, 'or read tokens');

select pg_temp.as_server();
update settings set value = '0' where key = 'quiet_to'; update settings set value = '24' where key = 'quiet_from';
delete from private.outbox;
select pg_temp.as_user('a');
select is(post_job(pg_temp.n(100), 't-plow', '', 'Now please', '{}', pg_temp.n(1), 'Gate code 1234', now() - interval '5 hours', now() - interval '4 hours', 'fixed', 4000, null, soon => true), 'open', 'a job can be for right away');
select ok((select asap and latest between now() + interval '3 hours' and now() + interval '5 hours' from jobs where id = pg_temp.n(100)), 'and the server decides how long that lasts');
select pg_temp.as_server();
select private.alert_nearby();
select is(pg_temp.pushed('b'), 1, 'someone close by hears about it');
select is(pg_temp.pushed('c'), 0, 'someone who turned that off does not');
select ok(not exists (select 1 from private.outbox where subject || body ~ 'Test St|1234|48220'), 'and it says nothing about where');
update settings set value = '0' where key = 'quiet_from';
select pg_temp.as_user('a');
select post_job(pg_temp.n(110), 't-plow', '', '', '{}', pg_temp.n(1), '', now() + interval '1 day', now() + interval '30 hours', 'fixed', 4000, null);
select post_job(pg_temp.n(111), null, 'Clean my kitchen at 12 Oak Street', 'All of it please', '{}', pg_temp.n(1), '', now() + interval '1 day', now() + interval '30 hours', 'fixed', 4000, null);
select pg_temp.as_server();
select private.alert_nearby();
select is(pg_temp.pushed('b'), 1, 'nobody is woken at night for a job that can wait');
update settings set value = '24' where key = 'quiet_from';
select private.morning_alerts();
select is(pg_temp.pushed('b'), 2, 'they hear in the morning');
select is(private.job_name(j), 'Your job', 'a title someone typed never goes on a lock screen') from jobs j where id = pg_temp.n(111);
select pg_temp.as_user('b');
select is((select asap from nearby_jobs() where id = pg_temp.n(100)), true, 'the feed marks it');
select make_offer(pg_temp.n(101), pg_temp.n(100), 4000, null, now() + interval '20 minutes', 60, 'On it');
select is(pg_temp.told('a'), 'Ben offered to do it for $40.', 'the customer hears of an offer');
select pg_temp.as_user('a');
select is((select count(*)::int from notices), 1, 'and reads only their own notices');
select accept_offer(pg_temp.n(101), 4000);
select is(pg_temp.told('a'), 'Ben offered to do it for $40.', 'nobody is told what they did themselves');
select ok(pg_temp.told('b') like 'Ana picked you for %', 'the worker is');
select read_notices();
select is((select count(*)::int from notices where read_at is null), 0, 'notices can be marked as read');
select send_message(pg_temp.n(102), pg_temp.n(100), pg_temp.id('b'), 'My secret plan');
select pg_temp.as_server();
select ok(not exists (select 1 from private.outbox where body like '%secret%'), 'a notification never carries what a message says');
select is((select replaces from private.outbox where recipient = 'token-of-b-phone' order by id desc limit 1), 'chat:' || pg_temp.n(100) || ':' || pg_temp.id('b'), 'and each chat has one at a time');
delete from auth.sessions where user_id = pg_temp.id('b');
delete from private.outbox;
select private.notify(pg_temp.id('b'), 'jobs', 'Test', 'Hello', '/you', email => true);
select is(pg_temp.pushed('b'), 0, 'a phone that was signed out gets nothing');
select is((select channel from private.outbox), 'email', 'and what matters goes by email');
insert into auth.sessions (id, user_id) values (pg_temp.id('b'), pg_temp.id('b'));
insert into private.outbox (channel, recipient, body) values ('push', 'token-of-b-phone', 'x');
select pg_temp.as_service();
select pg_temp.as_server();
select note_push((select id from private.outbox where channel = 'push'), 'ticket-1');
update private.push_tickets set at = now() - interval '20 minutes';
select is((select t from claim_receipts((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key')) t), 'ticket-1', 'what became of it is asked later');
select finish_receipts('{}', '{ticket-1}');
select is((select count(*)::int from private.push_tokens where token = 'token-of-b-phone'), 0, 'and a phone without the app is forgotten');
select pg_temp.as_user('b');
select save_push_token('token-of-b-phone', 'ios');
select pg_temp.as_server();
delete from private.outbox;
select private.notify(pg_temp.id('b'), 'jobs', 'Test', 'Booked', '/you', email => true);
select note_push((select id from private.outbox), gone => true);
select is((select body from private.outbox where channel = 'email'), 'Booked' || E'\n\nOpen the app to see it.', 'what a dead phone missed goes by email');
select throws_ok($$ select * from claim_receipts('x') $$, '42501', 'wrong_sender_key', 'only the database asks');

-- Watching someone arrive --------------------------------------------------------------------------
update payments set state = 'authorized', held_cents = cents, capture_before = now() + interval '5 days' where job_id = pg_temp.n(100);
select pg_temp.as_user('b');
select is(share_spot(pg_temp.n(100), 42.4, -83.1), false, 'nobody is followed before they set out');
select head_out(pg_temp.n(100));
select is(pg_temp.told('a'), 'Ben is on the way.', 'the customer hears when they do');
select is(share_spot(pg_temp.n(100), 42.4, -83.1), true, 'then the phone may say where it is');
select pg_temp.as_user('c');
select is(share_spot(pg_temp.n(100), 42.9, -83.1), false, 'someone else''s phone may not');
select is_empty($$ select * from where_is(pg_temp.n(100)) $$, 'or look');
select throws_ok($$ select * from private.spots $$, '42501', null, 'the table is closed');
select pg_temp.as_service();
select throws_ok($$ select * from claim_doors('x') $$, '42501', 'wrong_sender_key', 'only the database asks where doors are');
select pg_temp.as_server();
select is((select line1 from claim_doors((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key')) where job = pg_temp.n(100)), '1 Test St', 'the door is looked up once someone is on the way');
select note_door(pg_temp.n(100), 25.7, -80.2);
select is((select door from job_addresses where job_id = pg_temp.n(100)), null, 'a street in another town is not believed');
select note_door(pg_temp.n(100), 42.46, -83.13);
select pg_temp.as_user('a');
select results_eq($$ select lat, miles, minutes from where_is(pg_temp.n(100)) $$, $$ values (null::double precision, 4.4, 12) $$, 'the customer sees how far they are, but not where they set out from');
select pg_temp.as_user('b');
select share_spot(pg_temp.n(100), 42.42, -83.1);
select pg_temp.as_user('a');
select is((select lat from where_is(pg_temp.n(100))), 42.42::double precision, 'the pin shows once they are away from there');
select pg_temp.as_server();
update job_addresses set door = null where job_id = pg_temp.n(100);
select pg_temp.as_user('a');
select results_eq($$ select miles, minutes from where_is(pg_temp.n(100)) $$, $$ values (null::numeric, null::int) $$, 'without a door nobody is one minute away');
select pg_temp.as_server();
select note_door(pg_temp.n(100), 42.46, -83.13);
select pg_temp.as_user('b');
select is_empty($$ select * from where_is(pg_temp.n(100)) $$, 'the worker''s own view has no map');
select share_spot(pg_temp.n(100), 42.40, -83.1);
select start_job(pg_temp.n(100));
select pg_temp.as_server();
select is_empty($$ select 1 from private.spots where job_id = pg_temp.n(100) $$, 'where they were is gone once they start');
select isnt_empty($$ select 1 from private.concerns where kind = 'far_start' and job_id = pg_temp.n(100) $$, 'starting from miles away is noticed');
select pg_temp.as_user('b');
select submit_job(pg_temp.n(100));
select pg_temp.as_user('a');
select approve_job(pg_temp.n(100));

-- Repeating plans ---------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.plan(200, seen => 3000) $$, 'P0001', 'price_changed', 'the price on the screen has to be right');
select throws_ok($$ select pg_temp.plan(200, terms => '{"every_weeks":0,"weekdays":[1],"first_day":"2030-01-01","from_time":"09:00","to_time":"09:00"}') $$, 'P0001', 'bad_time', 'a plan starts within half a year');
select throws_ok($$ select pg_temp.plan(200, terms => jsonb_build_object('every_weeks', 0, 'weekdays', '[1]'::jsonb, 'first_day', current_date + 1, 'from_time', '09:00', 'to_time', '09:00')) $$, 'P0001', 'bad_plan', 'nonsense is refused');
select is(pg_temp.plan(200), 'on', 'a plan can start with nobody lined up');
select is(pg_temp.plan(200), 'on', 'sending it twice makes one');
select results_eq($$ select state, first_come, price_cents, plan_id from jobs where plan_id is not null $$, $$ values ('open', true, 4000, pg_temp.n(200)) $$, 'its first visit is an ordinary open job');
select is((select extract(hour from starts at time zone 'America/New_York')::int from next_visits(pg_temp.n(200)) limit 1), 9, 'at nine on the clock there');
select is((select count(*)::int from next_visits(pg_temp.n(200))), 6, 'and the next days are listed');
select pg_temp.plan(205, terms => jsonb_build_object('every_weeks', 1, 'weekdays', '[0,1,2,3,4,5,6]'::jsonb, 'first_day', current_date + 170, 'from_time', '09:00', 'to_time', '09:00'));
select is((select extract(hour from starts at time zone 'America/New_York')::int from next_visits(pg_temp.n(205)) limit 1), 9, 'still at nine after the clocks change');
select end_plan(pg_temp.n(205));
select throws_ok($$ delete from addresses where id = pg_temp.n(1) $$, 'P0001', 'place_in_plan', 'the place it is for cannot vanish');
select pg_temp.as_user('d');
select is_empty($$ select id from plans $$, 'a plan is private');
select is_empty($$ select * from plan_visits $$, 'and its visits');
select is_empty($$ select * from next_visits(pg_temp.n(200)) $$, 'and its days');
select throws_ok($$ select end_plan(pg_temp.n(200)) $$, '42501', 'not_your_job', 'nobody else ends it');
select throws_ok($$ select pause_plan(pg_temp.n(200)) $$, '42501', 'not_your_job', 'or pauses it');
select throws_ok($$ update plans set price_cents = 500 $$, '42501', null, 'or changes it directly');
select throws_ok($$ select private.run_plans() $$, '42501', null, 'or runs it');
select pg_temp.as_user('a');
select skip_visit(pg_temp.n(200), (select day from next_visits(pg_temp.n(200)) where state = 'coming' limit 1));
select throws_ok($$ select skip_visit(pg_temp.n(200), current_date + 3000) $$, 'P0001', 'not_possible_now', 'only a day it falls on can be skipped');
select is((select count(*)::int from next_visits(pg_temp.n(200)) where state = 'skipped'), 1, 'a later day can be skipped');
select ask_for_plan(pg_temp.n(200), pg_temp.id('b'));
select pg_temp.as_user('b');
select results_eq($$ select mine, city, customer_name, price_cents from work_plans() $$, $$ values (false, 'Ferndale', 'Ana', 4000) $$, 'the person asked sees what it is and where about');
select ok(not (select to_jsonb(w)::text ~ 'Test St|1234' from work_plans() w), 'but not the address or the gate code');
select is_empty($$ select id from plans $$, 'and cannot read the plan itself');
select throws_ok($$ select answer_plan(pg_temp.n(200), true, 100) $$, 'P0001', 'price_changed', 'they agree to a price they saw');
select answer_plan(pg_temp.n(200), true, 4000);
select is(pg_temp.told('a'), 'Ben will do this for you every time.', 'the customer hears');
select pg_temp.as_user('c');
select throws_ok($$ select answer_plan(pg_temp.n(200), true, 4000) $$, '42501', 'not_your_job', 'nobody answers for them');
select throws_ok($$ select leave_plan(pg_temp.n(200)) $$, '42501', 'not_your_job', 'or leaves for them');
select pg_temp.as_user('a');
select is((select state from jobs where plan_id = pg_temp.n(200)), 'open', 'what was posted before stays open');
select end_plan(pg_temp.n(200));
select is((select state from jobs where plan_id = pg_temp.n(200)), 'cancelled', 'ending it takes down what nobody took');

-- With someone lined up from the start
select is(pg_temp.plan(210, 'b'), 'asked', 'someone asked by name has to agree first');
select is_empty($$ select 1 from jobs where plan_id = pg_temp.n(210) $$, 'and nothing is booked until they do');
select pg_temp.as_user('b');
select answer_plan(pg_temp.n(210), true, 4000);
select results_eq($$ select state, booked_by, worker_id from jobs where plan_id = pg_temp.n(210) $$, $$ values ('booked', 'direct', pg_temp.id('b')) $$, 'then each visit is booked for them');
select ok(pg_temp.told('a') like 'Ben is booked for %', 'and the customer hears when');
select pg_temp.as_server();
select is((select count(*)::int from payments p join jobs j on j.id = p.job_id where j.plan_id = pg_temp.n(210) and p.kind = 'work'), 1, 'each visit has its own payment');
select private.run_plans('0 seconds');
select is((select count(*)::int from jobs where plan_id = pg_temp.n(210)), 1, 'running it again books nothing twice');
update settings set value = '5000' where key = 'late_cancel_fee_bps';
update jobs set starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours', earliest = now() + interval '3 hours', latest = now() + interval '4 hours' where plan_id = pg_temp.n(210);
update payments set state = 'authorized', held_cents = cents, intent_ref = 'pi_plans_210' where job_id in (select id from jobs where plan_id = pg_temp.n(210));
delete from private.money_ops where payment_id in (select p.id from payments p join jobs j on j.id = p.job_id where j.plan_id = pg_temp.n(210));
select pg_temp.as_user('a');
select cancel_job((select id from jobs where plan_id = pg_temp.n(210)), 'changed_mind');
select is((select count(*)::int from payments where kind = 'fee'), 0, 'a visit booked a moment ago is cancelled free, however close it is');

-- When they cannot make it
select pg_temp.as_server();
update settings set value = '0' where key = 'late_cancel_fee_bps';
insert into jobs (id, customer_id, worker_id, service_id, title, state, tier, pricing, price_cents, earliest, latest, starts_at, ends_at, booked_by, city, in_state, zip, point, time_zone, sent_hash)
select pg_temp.n(300), pg_temp.id('d'), pg_temp.id('b'), 't-plow', 'Test plowing', 'booked', 1, 'fixed', 4000, t.at, t.at, t.at, t.at + interval '1 hour', 'direct', 'Ferndale', 'MI', '48220', z.point, 'America/New_York', 'x'
from private.zips z, (select ((now() at time zone 'America/New_York')::date + 2 + time '09:00') at time zone 'America/New_York' as at) t where z.zip = '48220';
select pg_temp.as_user('a');
select pg_temp.plan(220, 'b');
select pg_temp.plan(230, 'b', true);
select pg_temp.as_user('b');
select answer_plan(pg_temp.n(220), true, 4000), answer_plan(pg_temp.n(230), true, 4000);
select pg_temp.as_user('a');
select is_empty($$ select 1 from jobs where plan_id = pg_temp.n(220) $$, 'a busy worker is not booked twice');
select results_eq($$ select state from plan_visits where plan_id = pg_temp.n(220) $$, $$ values ('missed') $$, 'the visit is marked as missed');
select results_eq($$ select state, worker_id from jobs where plan_id = pg_temp.n(230) $$, $$ values ('open', null::uuid) $$, 'or shown to others when the customer said so');
select pg_temp.as_user('b');
select leave_plan(pg_temp.n(220)), leave_plan(pg_temp.n(230));
select pg_temp.as_user('a');
select results_eq($$ select id, state, paused_for from plans where id in (pg_temp.n(220), pg_temp.n(230)) order by id $$, $$ values (pg_temp.n(220), 'paused', 'declined'), (pg_temp.n(230), 'on', null) $$,
  'when they leave, a plan with others to step in goes on');
select throws_ok($$ select resume_plan(pg_temp.n(220), 4000) $$, 'P0001', 'not_possible_now', 'the other needs someone new');
select resume_plan(pg_temp.n(220), 4000, true);
select is((select state from plans where id = pg_temp.n(220)), 'on', 'or everyone');
select end_plan(pg_temp.n(220)), end_plan(pg_temp.n(230));

-- Pausing, saying no, and moving
select pg_temp.plan(250);
select pause_plan(pg_temp.n(250));
select is((select state from jobs where plan_id = pg_temp.n(250)), 'cancelled', 'pausing takes down what nobody took');
select resume_plan(pg_temp.n(250), 4000);
select is((select count(*)::int from jobs where plan_id = pg_temp.n(250) and state = 'open'), 1, 'and starting again brings the same day back');
select ask_for_plan(pg_temp.n(250), pg_temp.id('c'));
select pg_temp.as_user('c');
select answer_plan(pg_temp.n(250), false);
select pg_temp.as_user('a');
select throws_ok($$ select ask_for_plan(pg_temp.n(250), pg_temp.id('c')) $$, 'P0001', 'they_said_no', 'a no is a no');
select ask_for_plan(pg_temp.n(250), pg_temp.id('b'));
select pg_temp.as_user('b');
select answer_plan(pg_temp.n(250), true, 4000);
select pg_temp.as_server();
delete from private.plan_nos;
select pg_temp.as_user('a');
select ask_for_plan(pg_temp.n(250), pg_temp.id('c'));
select block_member(pg_temp.id('c'));
select results_eq($$ select state, worker_id, asked_id from plans where id = pg_temp.n(250) $$, $$ values ('on', pg_temp.id('b'), null::uuid) $$, 'blocking someone who was only asked leaves the regular person');
delete from blocks;
update addresses set city = 'Marquette', zip = '49855' where id = pg_temp.n(1);
select results_eq($$ select state, paused_for, worker_id, zip::text from plans where id = pg_temp.n(250) $$, $$ values ('paused', 'declined', null::uuid, '49855') $$, 'nobody is held to a place they never saw');
select ok(pg_temp.told('b') like 'Ana moved out of your area%', 'and they hear why');
update addresses set city = 'Ferndale', zip = '48220' where id = pg_temp.n(1);
select end_plan(pg_temp.n(250));
select pg_temp.plan(260);
select ask_for_plan(pg_temp.n(260), pg_temp.id('b'));
select pg_temp.as_user('b');
select answer_plan(pg_temp.n(260), true, 4000);
select pg_temp.as_user('a');
update addresses set zip = '48067', city = 'Royal Oak' where id = pg_temp.n(1);
select results_eq($$ select state, worker_id, asked_id from plans where id = pg_temp.n(260) $$, $$ values ('asked', null::uuid, pg_temp.id('b')) $$, 'a move close by asks them again');
update addresses set city = 'Ferndale', zip = '48220' where id = pg_temp.n(1);
select end_plan(pg_temp.n(260));

-- Stopping by itself
select pg_temp.plan(240);
select pg_temp.as_server();
delete from jobs where plan_id = pg_temp.n(240);
delete from plan_visits where plan_id = pg_temp.n(240);
update settings set value = '200' where key = 'customer_fee_cents';
select private.run_plans('0 seconds');
select is((select paused_for from plans where id = pg_temp.n(240)), 'price', 'a new fee needs a new yes');
select pg_temp.as_user('a');
select throws_ok($$ select resume_plan(pg_temp.n(240), 4000) $$, 'P0001', 'price_changed', 'at the new total');
select resume_plan(pg_temp.n(240), 4200);
select is((select count(*)::int from jobs where plan_id = pg_temp.n(240) and state = 'open'), 1, 'and then it goes on');
select pg_temp.as_server();
update settings set value = '0' where key = 'customer_fee_cents';
update plans set fee_cents = 0;
update jobs set state = 'cancelled' where plan_id = pg_temp.n(240);
delete from plan_visits where plan_id = pg_temp.n(240);
update cards set removed_at = now() where user_id = pg_temp.id('a');
select private.run_plans('0 seconds');
select is((select paused_for from plans where id = pg_temp.n(240)), 'card', 'without a card nothing is booked');
update cards set removed_at = null where user_id = pg_temp.id('a');
update plans set state = 'on', paused_for = null where id = pg_temp.n(240);
update accounts set terms_version = 'old' where user_id = pg_temp.id('a');
select private.run_plans('0 seconds');
select is((select paused_for from plans where id = pg_temp.n(240)), 'terms', 'new terms need a new yes');
select ok(pg_temp.told('a') like 'This is paused. Our terms changed%', 'and the customer hears about it');
update accounts set terms_version = private.setting_text('terms_version') where user_id = pg_temp.id('a');

-- Weather ------------------------------------------------------------------------------------------
select pg_temp.as_user('a');
select throws_ok($$ select pg_temp.plan(400, kind => 'weather', service => 't-tutor') $$, 'P0001', 'bad_weather', 'weather has to have something to do with the work');
select throws_ok($$ select pg_temp.plan(400, kind => 'weather', terms => '{"weather":"snow","amount":0.1,"monthly_limit":2,"finish_hours":8}') $$, 'P0001', 'bad_weather', 'a dusting is not enough');
select pg_temp.plan(400, 'b', kind => 'weather');
select pg_temp.as_user('b');
select answer_plan(pg_temp.n(400), true, 4000);
select throws_ok($$ select note_weather('48220', 'x', now(), '[]') $$, '42501', null, 'members do not make weather');
select throws_ok($$ select * from private.weather_hours $$, '42501', null, 'or read what we keep');
select pg_temp.as_server();
select results_eq($$ select zip, lat, lon, grid from claim_weather((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key')) where zip = '48220' $$,
  $$ select '48220', round(extensions.st_y(point::extensions.geometry)::numeric, 4)::double precision, round(extensions.st_x(point::extensions.geometry)::numeric, 4)::double precision, null::text from private.zips where zip = '48220' $$,
  'the forecast is asked for the middle of the ZIP code');
select is_empty($$ select * from claim_weather((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key')) where zip = '48220' $$, 'and not again right away');
select pg_temp.sky(1.5, '1 hour', 6);
select is_empty($$ select 1 from jobs where plan_id = pg_temp.n(400) $$, 'too little snow books nobody');
select pg_temp.sky(5, '1 hour', 6, '2 days');
select is_empty($$ select 1 from jobs where plan_id = pg_temp.n(400) $$, 'an old forecast books nobody');
select pg_temp.sky(3, '1 hour', 6);
select results_eq($$ select state, starts_at >= date_trunc('hour', now()) + interval '7 hours', latest from jobs where plan_id = pg_temp.n(400) $$,
  $$ values ('booked', true, date_trunc('hour', now()) + interval '15 hours') $$, 'enough snow books the regular person for after it stops');
select ok(pg_temp.told('a') like 'About 3 inches of snow. Ben is booked for %2 hours to cancel free.', 'and the customer hears why, and how long they have to say no');
select pg_temp.sky(3.2, '2 hours', 6);
select pg_temp.sky(3.2, '1 hour', 7);
select is((select count(*)::int from jobs where plan_id = pg_temp.n(400)), 1, 'the same storm never books twice');
select pg_temp.sky(4.5, '1 hour', 10);
select results_eq($$ select state, starts_at >= date_trunc('hour', now()) + interval '11 hours' from jobs where plan_id = pg_temp.n(400) $$, $$ values ('booked', true) $$, 'a longer storm moves the visit');
select ok(pg_temp.told('b') like 'The storm is lasting longer.%', 'and both hear');
delete from private.weather_hours;
select pg_temp.sky(1, '1 hour', 10);
select is((select state from jobs where plan_id = pg_temp.n(400)), 'cancelled', 'if the snow does not come, neither does the visit');
select is((select state from plan_visits where plan_id = pg_temp.n(400)), 'called_off', 'and it does not count');
select pg_temp.sky(4, '1 hour', 10);
select is((select count(*)::int from jobs where plan_id = pg_temp.n(400) and state = 'booked'), 1, 'it can still come back');
-- Paused in between
update plans set state = 'paused', paused_for = 'customer' where id = pg_temp.n(400);
delete from private.weather_hours;
select pg_temp.sky(0.5, '1 hour', 10);
select is((select count(*)::int from jobs where plan_id = pg_temp.n(400) and state = 'booked'), 0, 'a visit is called off even while the plan is paused');
update plans set state = 'on', paused_for = null where id = pg_temp.n(400);
select pg_temp.sky(4, '1 hour', 10);
-- Two storms that become one
delete from private.weather_hours;
insert into jobs (id, customer_id, worker_id, service_id, title, state, tier, pricing, price_cents, earliest, latest, starts_at, ends_at, booked_by, city, in_state, zip, point, time_zone, sent_hash, plan_id)
select pg_temp.n(401), customer_id, worker_id, service_id, title, 'booked', tier, pricing, price_cents, now(), now() + interval '6 hours', now() + interval '30 minutes', now() + interval '50 minutes', 'direct', city, in_state, zip, point, time_zone, 'y', plan_id
from jobs where plan_id = pg_temp.n(400) and state = 'booked';
insert into plan_visits (plan_id, storm, estimate, job_id, state) values (pg_temp.n(400), tstzrange(now() - interval '16 hours', now() - interval '10 hours'), 4, pg_temp.n(401), 'made');
select pg_temp.sky(8, '-15 hours', 26);
select is((select count(*)::int from jobs where plan_id = pg_temp.n(400) and state = 'booked'), 1, 'two storms that grow together are one visit');
select public.note_weather('48220', 'grid', now(), jsonb_build_array(jsonb_build_object('weather', 'rain', 'hour', date_trunc('hour', now()) + interval '5 hours', 'value', 1)));
select public.note_weather('48220', 'grid', now(), jsonb_build_array(jsonb_build_object('weather', 'snow', 'hour', date_trunc('hour', now()) + interval '5 hours', 'value', 4)));
select is_empty($$ select 1 from private.weather_hours where weather = 'rain' and hour > now() $$, 'rain that became snow is not counted twice');
update plans set monthly_limit = 1 where id = pg_temp.n(400);
update plan_visits set storm = tstzrange(date_trunc('month', now() at time zone 'America/New_York') at time zone 'America/New_York', date_trunc('month', now() at time zone 'America/New_York') at time zone 'America/New_York' + interval '1 hour') where plan_id = pg_temp.n(400) and state = 'made';
delete from private.weather_hours;
select pg_temp.sky(6, '0 hours', 5);
select is((select count(*)::int from jobs where plan_id = pg_temp.n(400) and state = 'booked'), 1, 'the monthly limit holds') where extract(day from now() at time zone 'America/New_York') > 2;
select pg_temp.as_user('a');
select ok(pg_temp.told('a') like '%reached your limit for the month%', 'and the customer hears about it') where extract(day from now() at time zone 'America/New_York') > 2;
select pause_plan(pg_temp.n(400));
select block_member(pg_temp.id('b'));
select is((select worker_id from plans where id = pg_temp.n(400)), null, 'blocking someone ends their part in a plan');

-- Favorites, homes, vehicles, and pets --------------------------------------------------------------
delete from blocks;
insert into favorites (worker_id) values (pg_temp.id('c'));
select results_eq($$ select name, saved, last_service from my_people() $$, $$ values ('Cy Example', true, null), ('Ben Example', false, 't-plow') $$, 'saved people first, then people who worked for them');
select throws_ok($$ insert into favorites (worker_id) values (pg_temp.id('d')) $$, '42501', null, 'only someone who works can be saved');
select throws_ok($$ insert into favorites (user_id, worker_id) values (pg_temp.id('d'), pg_temp.id('c')) $$, '42501', null, 'and only by oneself');
insert into saved_things (kind, name, facts) values ('pet', 'Rex', '{"weight": 40}');
update addresses set facts = '{"bedrooms": 3}' where id = pg_temp.n(1);
select pg_temp.as_user('c');
select is_empty($$ select * from favorites $$, 'the worker cannot see who saved them');
select is_empty($$ select * from saved_things $$, 'pets are private');
select is_empty($$ update saved_things set name = 'Mine' returning 1 $$, 'and cannot be renamed by others');
select is_empty($$ delete from saved_things returning 1 $$, 'or removed');
select is_empty($$ delete from favorites returning 1 $$, 'nor can favorites');
select throws_ok($$ insert into saved_things (user_id, kind, name) values (pg_temp.id('a'), 'pet', 'X') $$, '42501', null, 'or added for them');

-- Inviting ------------------------------------------------------------------------------------------
select pg_temp.as_server();
update settings set value = '1000' where key = 'referral_reward_cents';
select pg_temp.as_user('a');
select set_config('test.code', (select code from my_invite()), true);
select ok(current_setting('test.code') ~ '^[A-HJKMNP-Z2-9]{8}$', 'everyone has a code that is easy to read out');
select throws_ok($$ select use_invite(current_setting('test.code')) $$, 'P0001', 'bad_code', 'which does not work for oneself');
select pg_temp.as_user('d');
select throws_ok($$ select use_invite('NOPE') $$, 'P0001', 'bad_code', 'a wrong code says so');
select is(use_invite(lower(left(current_setting('test.code'), 4)) || '-' || right(current_setting('test.code'), 4)), 'Ana', 'a friend can type it as they like');
select throws_ok($$ select use_invite(current_setting('test.code')) $$, 'P0001', 'code_too_late', 'once');
select throws_ok($$ select * from private.referrals $$, '42501', null, 'who invited whom is private');
select pg_temp.as_server();
update settings set value = '0' where key = 'referral_reward_cents';
select private.settle_referrals();
select is_empty($$ select 1 from rewards $$, 'joining alone earns nothing');
insert into cards (user_id, method_ref, fingerprint, brand, last4, exp_month, exp_year, chosen) values (pg_temp.id('d'), 'pm_plans_d', 'fp_plans_d', 'visa', '4242', 1, 2040, true);
insert into private.payers values (pg_temp.id('d'), 'cus_plans_d');
create function pg_temp.done(job int, who text, ago interval) returns void language plpgsql as $$
begin
  insert into jobs (id, customer_id, worker_id, service_id, title, state, tier, pricing, price_cents, earliest, latest, starts_at, ends_at, booked_by, city, in_state, zip, point, time_zone, sent_hash, completed_at, commission_bps)
  select pg_temp.n(job), pg_temp.id(who), pg_temp.id('c'), 't-plow', 'Test plowing', 'completed', 1, 'fixed', 5000, now() - ago, now() - ago, now() - ago, now() - ago + interval '1 hour', 'direct', 'Ferndale', 'MI', '48220', z.point, 'America/New_York', 'x', now() - ago, 1500
  from private.zips z where z.zip = '48220';
  insert into job_parts (id, job_id, kind, title, cents, starts_at, state) values (pg_temp.n(job), pg_temp.n(job), 'whole', 'Test plowing', 5000, now() - ago, 'approved');
  insert into payments (id, job_id, part_id, kind, customer_id, worker_id, cents, commission_bps, goal, state, authorize_at, intent_ref) values (pg_temp.n(job), pg_temp.n(job), pg_temp.n(job), 'work', pg_temp.id(who), pg_temp.id('c'), 5000, 1500, 'capture', 'authorized', now() - ago, 'pi_' || job);
  perform private.payment_captured(p, 'ch_' || job, 175, 'txn_' || job) from payments p where p.id = pg_temp.n(job);
end $$;
select pg_temp.done(500, 'd', '1 hour');
select private.settle_referrals();
select is_empty($$ select 1 from rewards $$, 'nor does a job that can still be disputed');
update jobs set completed_at = now() - interval '4 days' where id = pg_temp.n(500);
select private.settle_referrals();
select results_eq($$ select member_id, cents, sent_at is not null from rewards order by member_id $$, $$ values (pg_temp.id('a'), 1000, false), (pg_temp.id('d'), 1000, true) $$,
  'both earn what was promised when they joined, and it goes back where a job was paid');
select results_eq($$ select kind, cents, ref from private.money_ops where refund_id in (select id from refunds where reward) $$, $$ values ('refund', 1000, 'ch_500') $$, 'as a refund to the same card');
select is((select sum(e.cents)::int from private.ledger_entries e join private.ledger_txns t on t.id = e.txn_id where t.payment_id = pg_temp.n(500) and e.account = 'rewards'), 1000, 'which we pay for');
select is((select net_cents from earnings where payment_id = pg_temp.n(500)), 4250, 'and the worker''s share is untouched');
select finish_money((select id from private.money_ops where refund_id in (select id from refunds where reward)), '{"done":{"refund":"re_1","entry":"txn_re_1"}}');
select is((select coalesce(sum(e.cents), 0)::int from private.ledger_entries e join private.ledger_txns t on t.id = e.txn_id where t.payment_id = pg_temp.n(500) and e.account = 'held'), 0, 'nothing is left hanging in the ledger');
select throws_ok($$ select private.give_back(pg_temp.n(500), 4500, null) $$, 'P0001', 'bad_amount', 'a later refund cannot give the same money back twice');
select lives_ok($$ select private.give_back(pg_temp.n(500), 4000, null) $$, 'but can give the rest');
select pg_temp.done(501, 'a', '4 days');
select private.settle_referrals();
select is((select count(*)::int from rewards where sent_at is null), 0, 'the one who invited gets theirs after a paid job');
select private.settle_referrals();
select is((select count(*)::int from rewards), 2, 'and nobody earns twice');
select is((select count(*)::int from private.rewarded_cards), 1, 'the card is remembered, scrambled');
select pg_temp.as_user('d');
select is((select count(*)::int from rewards), 1, 'rewards are private');
select throws_ok($$ insert into rewards (member_id, friend_id, cents) values (pg_temp.id('d'), pg_temp.id('a'), 100000) $$, '42501', null, 'and not self-service');

-- Leaving -------------------------------------------------------------------------------------------
select pg_temp.as_server();
select private.erase_member(pg_temp.id('a'));
select is_empty($$ select 1 from notices where title || body ~ 'Ana' $$, 'no notice names them anymore');
select is_empty($$ select 1 from plans where customer_id = pg_temp.id('a') union all select 1 from favorites where user_id = pg_temp.id('a') union all select 1 from saved_things where user_id = pg_temp.id('a')
  union all select 1 from notices where user_id = pg_temp.id('a') union all select 1 from private.invite_codes where user_id = pg_temp.id('a') $$, 'an erased member leaves none of this behind');
select * from finish();
rollback;
