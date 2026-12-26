begin;
set local search_path = public, extensions;
select no_plan();

-- Ana hires. Ben and Cy work. Dee is unrelated. Tia, Finn, and Owen are staff.
create function pg_temp.id(who text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000000' || encode(who::bytea, 'hex'))::uuid $$;
-- The license this test sent, whatever else waits on a developer's computer.
create function pg_temp.waiting() returns uuid language sql as $$ select (l ->> 'id')::uuid from jsonb_array_elements(staff_licenses()) l where l ->> 'number' = 'E-1' $$;
create function pg_temp.job(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(who text, level text default 'aal1', fresh boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(who), 'role', 'authenticated', 'aal', level, 'amr',
    jsonb_build_array(jsonb_build_object('method', 'otp', 'timestamp', extract(epoch from now())::bigint - case when fresh then 5 else 9999 end))
    || case level when 'aal2' then jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint - 9999)) else '[]' end)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_guest() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true);
end $$;
create function pg_temp.as_server() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true); perform set_config('role', 'postgres', true);
end $$;
grant execute on function pg_temp.id, pg_temp.waiting, pg_temp.job, pg_temp.as_user, pg_temp.as_guest, pg_temp.as_server to public;

insert into auth.users (id, email, email_confirmed_at, phone, phone_confirmed_at)
select pg_temp.id(who), who || '-trust@example.com', now(), '1555555030' || n, now() from unnest(array['a','b','c','d','t','f','o']) with ordinality t(who, n);
update accounts set adult_attested_at = now(), terms_version = private.setting_text('terms_version'), work_terms_version = private.setting_text('work_terms_version')
where user_id in (select pg_temp.id(w) from unnest(array['a','b','c','d']) w);
update profiles set display_name = case user_id when pg_temp.id('a') then 'Ana Example' when pg_temp.id('b') then 'Ben Example' when pg_temp.id('c') then 'Cy Example' else 'Dee Example' end
where user_id in (select pg_temp.id(w) from unnest(array['a','b','c','d']) w);
insert into private.staff values (pg_temp.id('t'), 'trust'), (pg_temp.id('f'), 'finance'), (pg_temp.id('o'), 'owner');
delete from private.staff where user_id not in (select pg_temp.id(w) from unnest(array['t','f','o']) w);
insert into services (id, category_id, name, tier, trade, pricing, questions) values
  ('t-mow', 'lawn-garden', 'Test mowing work', 1, null, '{fixed,hourly,offers}', '[{"id":"else","ask":"What else?","type":"text"}]'),
  ('t-home', 'lawn-garden', 'Test home work', 2, null, '{fixed,offers}', '[]'), ('t-wire', 'lawn-garden', 'Test wiring work', 3, 'electrical', '{fixed,offers}', '[]');
insert into worker_profiles (user_id, state, zip, radius_miles) values (pg_temp.id('b'), 'MI', '48220', 15), (pg_temp.id('c'), 'MI', '48220', 15);
insert into worker_services (worker_id, service_id, pricing, rate_cents, instant_book) select pg_temp.id(w), 't-mow', 'fixed', 4000, true from unnest(array['b','c']) w;
insert into addresses (id, user_id, label, line1, city, state, zip) values (pg_temp.job(901), pg_temp.id('a'), 'Home', '1 Test St', 'Ferndale', 'MI', '48220');
insert into cards (user_id, method_ref, fingerprint, brand, last4, exp_month, exp_year, chosen) values (pg_temp.id('a'), 'pm_ta', 'print_ta', 'visa', '4242', 12, 2030, true);
create function pg_temp.post(n int, title text default 'Mow the front', details text default '') returns text language sql as $$
  select post_job(pg_temp.job(n), 't-mow', title, details, '{}', pg_temp.job(901), 'Side gate, call 248-555-0199', now() + interval '1 day',
    now() + interval '28 hours', 'fixed', 4000, null, false, '{}') $$;
create function pg_temp.booked(n int, worker text, in_state text default 'booked') returns void language sql as $$
  insert into public.jobs (id, customer_id, worker_id, service_id, title, details, state, tier, pricing, price_cents, earliest, latest, starts_at, ends_at, booked_by, city, in_state, zip, point, time_zone, sent_hash)
  select pg_temp.job(n), pg_temp.id('a'), pg_temp.id(worker), 't-mow', 'Job number ' || n, 'By the shed', in_state, 1, 'fixed', 4000, now() - interval '1 hour', now() + interval '3 days',
    now() + n * interval '2 hours', now() + n * interval '2 hours' + interval '1 hour', 'offer', 'Ferndale', 'MI', '48220', z.point, 'America/New_York', 'x' from private.zips z where z.zip = '48220';
  insert into public.threads (job_id, worker_id, customer_id) values (pg_temp.job(n), pg_temp.id(worker), pg_temp.id('a')); $$;
create function pg_temp.opens(photo text) returns boolean language sql security definer as $$ select private.may_open_photo(photo) $$;
grant execute on function pg_temp.post, pg_temp.opens to public;
create function pg_temp.check_is(who text, of text) returns text language sql as $$ select status || coalesce(':' || problem, '') from verifications where user_id = pg_temp.id(who) and kind = of $$;

-- Terms
update accounts set terms_version = 'old' where user_id = pg_temp.id('a');
select pg_temp.as_user('a');
select throws_ok($$ select pg_temp.post(1) $$, 'P0001', 'terms_required', 'new terms have to be agreed to before posting');
select throws_ok($$ select agree('old') $$, 'P0001', 'terms_changed', 'and only the ones in force count');
select agree((select value #>> '{}' from settings where key = 'terms_version'));

-- ID checks
select pg_temp.as_user('b');
select throws_ok($$ select may_start_check('background') $$, 'P0001', 'id_first', 'the ID check comes first');
select is(may_start_check('identity'), null, 'there is no open visit yet');
select throws_ok($$ select start_check(pg_temp.id('b'), 'identity', 'vs_x') $$, '42501', null, 'a member cannot record a check');
select throws_ok($$ select note_check('vs_x', '{"state":"passed"}') $$, '42501', null, 'or its result');
select pg_temp.as_server();
select is(start_check(pg_temp.id('b'), 'identity', 'vs_b1'), 'vs_b1', 'the visit is recorded');
select is(start_check(pg_temp.id('b'), 'identity', 'vs_b2'), 'vs_b1', 'a second tap uses the same one');
select note_check('vs_b1', '{"state":"failed","problem":"document"}');
select is(pg_temp.check_is('b', 'identity'), 'failed:document', 'a failure says what to fix');
select start_check(pg_temp.id('b'), 'identity', 'vs_b3');
select note_check('vs_b3', '{"state":"failed","problem":"selfie"}');
select note_check('vs_b3', '{"state":"passed","adult":true,"person":"Ben Example|1990-1-1"}');
select is(pg_temp.check_is('b', 'identity'), 'passed', 'a good one passes, even after a bad try on the same page');
select is_empty($$ select 1 from private.persons where person_key ilike '%ben%' $$, 'the name is not kept');
select note_check('vs_b1', '{"state":"failed","problem":"document"}');
select is(pg_temp.check_is('b', 'identity'), 'passed', 'an old visit changes nothing');
select start_check(pg_temp.id('c'), 'identity', 'vs_c1');
select note_check('vs_c1', '{"state":"passed","adult":true,"person":"BEN example|1990-1-1"}');
select is(pg_temp.check_is('c', 'identity'), 'review:unsure', 'one person cannot check in on two accounts');
select pg_temp.as_user('c');
select throws_ok($$ select may_start_check('identity') $$, 'P0001', 'in_review', 'and waits for staff');
select is((select count(*)::int from verifications), 1, 'a member reads only their own checks');
select pg_temp.as_user('t', 'aal2');
select set_config('request.jwt.claims', jsonb_set(current_setting('request.jwt.claims')::jsonb, '{amr,1,timestamp}', to_jsonb(extract(epoch from now())::bigint - 13 * 3600))::text, true);
select throws_ok('select staff_home()', '42501', 'not_allowed', 'yesterday''s authenticator code does not open the console');
select pg_temp.as_user('t', 'aal2');
select is(jsonb_array_length(staff_checks() -> 0 -> 'same_person'), 1, 'staff see the other account');
select throws_ok($$ select decide_check(pg_temp.id('c'), 'identity', true, 'ok') $$, 'P0001', 'reason_required', 'a decision needs a reason');
select decide_check(pg_temp.id('c'), 'identity', true, 'Twins, both IDs checked by hand');
select pg_temp.as_server();
select is(pg_temp.check_is('c', 'identity'), 'passed', 'and staff can pass them');
select start_check(pg_temp.id('d'), 'identity', 'vs_d1');
select note_check('vs_d1', '{"state":"passed","adult":false}');
select is(pg_temp.check_is('d', 'identity'), 'failed:under_18', 'someone under 18 fails');
select is((select status from accounts where user_id = pg_temp.id('d')), 'suspended', 'and is suspended');
delete from verifications where user_id = pg_temp.id('d');
select start_check(pg_temp.id('d'), 'identity', 'vs_d2');
select note_check('vs_d2', '{"state":"passed","adult":false}');
select is(pg_temp.check_is('d', 'identity'), 'failed:under_18', 'the answer is kept for someone already suspended');
select pg_temp.as_user('t', 'aal2');
select throws_ok($$ select decide_check(pg_temp.id('t'), 'identity', true, 'I know who I am') $$, 'P0001', 'about_you', 'nobody decides about themselves');
select throws_ok($$ select restore_member(pg_temp.id('d'), 'They asked very nicely') $$, 'P0001', 'under_18', 'which staff cannot undo');
select pg_temp.as_server();
update verifications set problem = null where user_id = pg_temp.id('d');
update accounts set status = 'active' where user_id = pg_temp.id('d');

-- Background checks
select pg_temp.as_user('b');
select is(may_start_check('background'), null, 'a checked worker may start one');
select pg_temp.as_server();
insert into worker_services (worker_id, service_id, pricing, rate_cents) values (pg_temp.id('b'), 't-home', 'fixed', 6000);
create function pg_temp.may(who text) returns text language sql as $$ select coalesce(string_agg(service_id, ',' order by service_id), '') from worker_services
  where worker_id = pg_temp.id(who) and qualified_until > now() $$;
select start_check(pg_temp.id('b'), 'background', 'inv_b', 'cand_b');
select is((select ref from find_check('cand_b')), 'inv_b', 'a message about the person finds the check');
select note_check('inv_b', '{"state":"review","problem":"review","report":"rep_b"}');
select is(pg_temp.may('b'), 't-mow', 'a report someone has to read opens nothing');
select note_check('inv_b', '{"state":"review","problem":"pre_adverse"}');
select is(pg_temp.check_is('b', 'background'), 'review:pre_adverse', 'the first notice is shown');
select note_check('inv_b', '{"state":"passed","person":"Ben Example|1990-1-1"}');
select is(pg_temp.may('b'), 't-home,t-mow', 'approval opens work in homes');
update private.check_runs set passed_at = now() - interval '100 days' where ref = 'inv_b';
select note_check('inv_b', '{"state":"passed"}');
select is((select expires_at from verifications where user_id = pg_temp.id('b') and kind = 'background'), now() - interval '100 days' + make_interval(days => private.setting_int('background_valid_days')),
  'hearing it again does not make it last longer');
select note_check('inv_b', jsonb_build_object('state', 'failed', 'problem', 'adverse', 'read_at', now() - interval '1 hour'));
select is(pg_temp.check_is('b', 'background'), 'passed', 'an answer read earlier never replaces a later one');
select note_check('inv_b', '{"state":"failed","problem":"adverse"}');
select is(pg_temp.may('b'), 't-mow', 'a later decision against them closes it again');
select pg_temp.as_user('b');
select throws_ok($$ select may_start_check('background') $$, 'P0001', 'not_possible_now', 'and they cannot buy another');
select pg_temp.as_server();
select note_check('inv_b', '{"state":"review","problem":"disputed"}');
select is(pg_temp.check_is('b', 'background'), 'review:disputed', 'a dispute with the company reopens it');
select note_check('inv_b', '{"state":"passed"}');

select start_check(pg_temp.id('c'), 'background', 'inv_c', 'cand_c');
select note_check('inv_c', '{"state":"passed","person":"A Friend|1991-1-1","report":"rep_c"}');
select is(pg_temp.check_is('c', 'background'), 'review:unsure', 'a clean report about somebody else opens nothing');
select is((select count(*)::int from private.concerns where kind = 'different_person' and member_id = pg_temp.id('c') and urgent), 1, 'and staff hear at once');
select pg_temp.as_user('t', 'aal2');
select decide_check(pg_temp.id('c'), 'background', false, 'The report has another birthday');
select pg_temp.as_server();
select note_check('inv_c', '{"state":"passed","person":"A Friend|1991-1-1"}');
select is(pg_temp.check_is('c', 'background'), 'failed:not_confirmed', 'which hearing "clear" again does not undo');
select start_check(pg_temp.id('c'), 'background', 'inv_c2', 'cand_c2');
select note_check('inv_c2', '{"state":"passed"}');
select is(pg_temp.check_is('c', 'background'), 'review:unsure', 'a report with no name waits for staff too');
select pg_temp.as_user('t', 'aal2');
select is((select c ->> 'id_ref' from jsonb_array_elements(staff_checks()) c where c ->> 'kind' = 'background' and c -> 'member' ->> 'id' = pg_temp.id('c')::text), 'vs_c1', 'staff can compare it with the ID');
select decide_check(pg_temp.id('c'), 'background', true, 'Same person, married name');
select pg_temp.as_server();
select note_check('inv_c2', '{"state":"passed"}');
select is(pg_temp.check_is('c', 'background'), 'passed', 'and once they settle it, it stays settled');

-- Another phone, and random face checks
select note_phone(pg_temp.job(801), pg_temp.id('b'), 'ios', true);
update worker_profiles set status = 'active' where user_id in (pg_temp.id('b'), pg_temp.id('c'));
select is((select recheck_by from verifications where user_id = pg_temp.id('b') and kind = 'identity'), null, 'the first phone asks for nothing');
select note_phone(pg_temp.job(802), pg_temp.id('b'), 'ios', false);
select ok((select recheck_by from verifications where user_id = pg_temp.id('b') and kind = 'identity') > now(), 'a second phone asks for a face check');
select is((select max(qualified_until) from worker_services where worker_id = pg_temp.id('b')), now() + interval '3 days', 'and work stops if it is not done');
select pg_temp.as_user('b');
select is(may_start_check('identity'), null, 'they may do it');
select pg_temp.as_server();
select start_check(pg_temp.id('b'), 'identity', 'vs_b4');
select is(pg_temp.check_is('b', 'identity'), 'passed:needs_you', 'and stay cleared while they do');
select note_check('vs_b4', '{"state":"passed","adult":true,"person":"Someone Else|1980-5-5"}');
select is(pg_temp.check_is('b', 'identity'), 'review:unsure', 'another person''s ID stops them');
select pg_temp.as_user('t', 'aal2');
select decide_check(pg_temp.id('b'), 'identity', true, 'Changed their name, papers seen');
select pg_temp.as_server();
select is((select recheck_by from verifications where user_id = pg_temp.id('b') and kind = 'identity'), null, 'staff can clear it');
select note_phone(pg_temp.job(803), pg_temp.id('b'), 'ios', false);
select start_check(pg_temp.id('b'), 'identity', 'vs_b5');
select note_check('vs_b5', '{"state":"passed","adult":true,"person":"Someone Else|1980-5-5"}');
select is(pg_temp.check_is('b', 'identity'), 'passed', 'and the new name is not questioned again');

-- Proof of the app
select pg_temp.as_user('b');
select is(length(new_challenge()), 64, 'a phone gets a challenge');
select throws_ok($$ select take_challenge(pg_temp.id('b')) $$, '42501', null, 'which only the server uses');
select pg_temp.as_server();
select isnt(take_challenge(pg_temp.id('b')), null, 'once');
select is(take_challenge(pg_temp.id('b')), null, 'and not again');

-- Licenses
select pg_temp.as_user('b');
insert into worker_licenses (trade, state, number, expires_on) values ('electrical', 'MI', 'E-1', current_date + 5);
select throws_ok($$ select decide_license((select id from worker_licenses), true, null, 'I approve my own') $$, '42501', 'not_allowed', 'a worker cannot approve their license');
select pg_temp.as_user('t', 'aal2');
select throws_ok($$ select decide_license(pg_temp.waiting(), false, null, 'Not in the register') $$, 'P0001', 'reason_required', 'turning one down needs a reason the worker sees');
select decide_license(pg_temp.waiting(), true, null, 'Found in the state register');
select throws_ok($$ select decide_rule(save_rule('MI', 'electrical', null, true, 'Test license', 'https://example.gov/x'), true) $$, 'P0001', 'read_source_first', 'a rule is approved only after reading its source');
select decide_rule(save_rule('MI', 'electrical', null, true, 'Test license', 'https://example.gov/x'), true, true);
select pg_temp.as_server();
insert into worker_services (worker_id, service_id, pricing, rate_cents) values (pg_temp.id('b'), 't-wire', 'fixed', 9000);
select is(pg_temp.may('b'), 't-home,t-mow,t-wire', 'license, rule, and checks together open licensed work');
select private.watch_checks();
select is((select count(*)::int from private.outbox where subject like 'Your Electrical license%'), 1, 'the worker hears before it runs out');
select private.watch_checks();
select is((select count(*)::int from private.outbox where subject like 'Your Electrical license%'), 1, 'once');

select pg_temp.as_user('b');
select lives_ok($$ insert into worker_licenses (trade, state, number, expires_on) values ('electrical', 'MI', 'E-1', current_date + 400) $$, 'a renewal has the same number');
select pg_temp.as_user('c');
insert into worker_licenses (trade, state, number, expires_on) values ('electrical', 'MI', 'e 1', current_date + 400);
select pg_temp.as_user('t', 'aal2');
select is((select jsonb_array_length(l -> 'also_held_by') from jsonb_array_elements(staff_licenses()) l where l ->> 'number' = 'e 1'), 2, 'staff see who else uses that number');
select pg_temp.as_server();
select is(pg_temp.may('b'), 't-home,t-mow,t-wire', 'the old license counts while the new one waits');
select pg_temp.as_user('t', 'aal2');
select decide_license((select (l ->> 'id')::uuid from jsonb_array_elements(staff_licenses('approved')) l where l ->> 'number' = 'E-1'), false, 'not_active', 'The state suspended it today');
select pg_temp.as_server();
select is(pg_temp.may('b'), 't-home,t-mow', 'staff can take an approved one back');

-- What people write
select is(private.without_contacts('Call (248) 555-0199 or 248.555.0199 or +1 248 555 0199'), 'Call [number removed] or [number removed] or [number removed]', 'phone numbers go');
select is(private.without_contacts('me@example.com and me (at) example (dot) com'), '[email removed] and [email removed]', 'and email addresses');
select is(private.without_contacts('12 x 20 ft, built 1998, $1,250, order 48220-1234'), '12 x 20 ft, built 1998, $1,250, order 48220-1234', 'ordinary numbers stay');
select is_empty($$ select n from unnest(array['I have a check valve to replace', 'Please check the cash register drawer', 'Kill the weeds by your fence', 'Show me your work first',
  'Beat the rug please', 'Is the app price final?', 'I will shoot you a picture']) n where private.message_about(n) = 'abuse' $$, 'ordinary talk is not a threat');
select results_eq($$ select private.message_about(n) from unnest(array['Do you take Venmo?', 'just pay me directly', 'I will kill you', 'cancel it on the app and we split the fee']) with ordinality x(n, i) order by i $$,
  $$ values ('payment'), ('payment'), ('abuse'), ('payment') $$, 'the rest is noticed');
select is(private.without_contacts(n), '[number removed]', n || ' goes') from unnest(array['248/555/0199', '248_555_0199', '2 4 8 5 5 5 0 1 9 9', '248 555 01 99']) n;
select is(private.without_contacts('ana at example dot com'), '[email removed]', 'an email in words goes');
select is(private.message_about(n), 'payment', n || ' is noticed') from unnest(array['Ven-mo?', 'v e n m o', 'V.e.n.m.o', 'ｖｅｎｍｏ']) n;
select is(private.message_about(n), null, n || ' is fine') from unnest(array['I can be there at 5 or 6', 'a b c d', 'Look at the dot on the wall', 'Mix 2 4 6 8 screws', 'Do not check-in early']) n;
select throws_ok(format('select private.keep_it_here(%L)', n), 'P0001', 'no_contact_details', n || ' is not for a public page') from unnest(array['See www.example.com', 'I am @anas_mowing', 'https://example.com/me', 'find me on anasmowing.com']) n;
select lives_ok($$ select private.keep_it_here('Build this: https://example.com/shelf', false) $$, 'a job may link to the thing to build');
select pg_temp.as_user('a');
select throws_ok($$ select pg_temp.post(1, 'Mow the front', 'Text me at 248 555 0199') $$, 'P0001', 'no_contact_details', 'a post cannot carry a phone number');
select throws_ok($$ select pg_temp.post(1, 'Mow the front', 'I pay in Venmo') $$, 'P0001', 'no_outside_payment', 'or another way to pay');
select throws_ok($$ update profiles set display_name = 'Ana 248-555-0199' $$, 'P0001', 'no_contact_details', 'nor can a name');
select lives_ok($$ select pg_temp.post(1) $$, 'the note for the booked worker may');
select pg_temp.as_user('c');
select throws_ok($$ select make_offer(pg_temp.job(701), pg_temp.job(1), 4000, null, now() + interval '25 hours', 60, 'Email cy@example.com') $$, 'P0001', 'no_contact_details', 'nor an offer');
select throws_ok($$ select make_offer(pg_temp.job(701), pg_temp.job(1), 4000, null, now() + interval '25 hours', 60, '',
  jsonb_build_array(jsonb_build_object('title', 'Call 248-555-0199', 'cents', 2000, 'starts_at', now() + interval '25 hours'), jsonb_build_object('title', 'Rest', 'cents', 2000, 'starts_at', now() + interval '25 hours 30 minutes'))) $$,
  'P0001', 'no_contact_details', 'or the name of a stage');
select pg_temp.as_server();
update accounts set work_terms_version = 'old' where user_id = pg_temp.id('c');
select pg_temp.as_user('c');
select throws_ok($$ select make_offer(pg_temp.job(701), pg_temp.job(1), 4000, null, now() + interval '25 hours', 60, 'Hi') $$, 'P0001', 'work_terms_required', 'nobody works under an agreement they have not read');
select pg_temp.as_server();
select throws_ok($$ select private.book(pg_temp.job(1), 'accept_offer', 'customer', pg_temp.id('c'), 4000, null, now() + interval '25 hours', 60) $$, 'P0001', 'worker_not_cleared', 'or is booked under one');
update accounts set work_terms_version = private.setting_text('work_terms_version') where user_id = pg_temp.id('c');
select pg_temp.booked(2, 'b');
select pg_temp.as_user('b');
select is(send_message(pg_temp.job(711), pg_temp.job(2), pg_temp.id('b'), 'My number is 248-555-0199'), 'sent', 'a number in chat');
select results_eq($$ select body, flag from messages where id = pg_temp.job(711) $$, $$ values ('My number is [number removed]', 'contact') $$, 'is taken out and marked');
select is(send_message(pg_temp.job(712), pg_temp.job(2), pg_temp.id('b'), 'I will hurt you'), 'refused', 'a threat is not delivered');
select is((select count(*)::int from messages), 1, 'nobody gets it');
select send_message(pg_temp.job(713), pg_temp.job(2), pg_temp.id('b'), 'Venmo?'), send_message(pg_temp.job(714), pg_temp.job(2), pg_temp.id('b'), 'Zelle?'), send_message(pg_temp.job(715), pg_temp.job(2), pg_temp.id('b'), 'Cash app?');
select pg_temp.as_server();
select is((select count(*)::int from private.concerns where kind = 'outside_payment' and member_id = pg_temp.id('b')), 1, 'staff hear once about someone who keeps asking');
select is((select urgent from private.concerns where kind = 'abusive_message' and member_id = pg_temp.id('b')), true, 'and at once about a threat');

-- Reports
select pg_temp.as_user('a');
select report(pg_temp.job(721), 'message', 'outside_payment', 'Asked me twice', item => pg_temp.job(713));
select report(pg_temp.job(721), 'message', 'outside_payment', 'Asked me twice', item => pg_temp.job(713));
select is((select count(*)::int from reports), 1, 'a report is sent once');
select throws_ok($$ select report(pg_temp.job(722), 'person', 'scam', '', member => pg_temp.id('d')) $$, '42501', 'not_found', 'nobody reports someone they never met');
select throws_ok($$ insert into reports (id, reporter_id, member_id, about, kind) values (pg_temp.job(723), pg_temp.id('a'), pg_temp.id('b'), 'person', 'scam') $$, '42501', null, 'or writes one directly');
select pg_temp.as_user('b');
select is((select count(*)::int from reports), 0, 'the person reported does not see it');
select pg_temp.as_user('d');
select throws_ok($$ select report(pg_temp.job(724), 'message', 'scam', '', item => pg_temp.job(713)) $$, '42501', 'not_found', 'a stranger cannot find out whether a message exists');
select pg_temp.as_user('t', 'aal2');
select is((select c -> 'report' ->> 'said' from jsonb_array_elements(staff_concerns()) c where c ->> 'item' = pg_temp.job(721)::text), 'Venmo?', 'staff see what was said');
select take_down_words('message', pg_temp.job(713), 'Asks for payment outside');
select is((select c -> 'report' ->> 'said' from jsonb_array_elements(staff_concerns()) c where c ->> 'item' = pg_temp.job(721)::text), 'Venmo?', 'even after the message is taken down');
select pg_temp.as_user('f', 'aal2');
select is((select c -> 'report' ->> 'said' from jsonb_array_elements(staff_concerns()) c where c ->> 'item' = pg_temp.job(721)::text), null, 'finance sees that there is a report, not what was said');
select pg_temp.as_user('a');
select is((select body from messages where id = pg_temp.job(713)), 'Removed by our team', 'the other side sees that it was removed');
select pg_temp.as_user('t', 'aal2');
select close_concern((select (c ->> 'id')::bigint from jsonb_array_elements(staff_concerns()) c where c ->> 'item' = pg_temp.job(721)::text), 'Warned them by email');
select pg_temp.as_user('a');
select isnt((select closed_at from reports), null, 'the reporter sees that it was looked at');

-- Sharing a job
select set_config('test.link', share_job(pg_temp.job(2)), true);
select pg_temp.as_user('d');
select throws_ok($$ select share_job(pg_temp.job(2)) $$, '42501', 'not_your_job', 'a stranger cannot share it');
select pg_temp.as_guest();
select results_eq($$ select from_name, with_name, city, state from shared_trip(current_setting('test.link')) $$, $$ values ('Ana', 'Ben', 'Ferndale', 'booked') $$, 'a friend with the link sees first names and the town');
select is_empty($$ select 1 from shared_trip('guess') $$, 'a guess shows nothing');
select pg_temp.as_server();
select is_empty($$ select 1 from private.shared_trips where link_hash = current_setting('test.link') $$, 'the link itself is not stored');
select pg_temp.as_user('a');
select stop_sharing(pg_temp.job(2));
select pg_temp.as_guest();
select is_empty($$ select 1 from shared_trip(current_setting('test.link')) $$, 'it stops when they say so');

-- Photos
select pg_temp.as_user('a');
select add_photo(pg_temp.job(731), pg_temp.job(1), 'job'), add_photo(pg_temp.job(732), pg_temp.job(1), 'job');
select pg_temp.as_server();
select is(finish_photo(pg_temp.job(731), claim_photo(pg_temp.job(731)), 'Weapons'), true, 'a doubtful picture is held');
select is(claim_photo(pg_temp.job(731)), null, 'and nothing can take its place');
select throws_ok($$ select finish_photo(pg_temp.job(731), gen_random_uuid()) $$, 'P0001', 'already_added', 'or let it through');
select pg_temp.as_user('a');
select throws_ok($$ select add_photo(pg_temp.job(731), pg_temp.job(1), 'job') $$, 'P0001', 'already_added', 'and cannot be swapped for another while a person decides');
select throws_ok($$ select add_photo(pg_temp.job(732), pg_temp.job(1), 'job', true) $$, 'P0001', 'already_added', 'nor can a photo become a video');
select pg_temp.as_server();
select refuse_photo(pg_temp.job(732), 'Explicit');
select pg_temp.as_user('c');
select is((select count(*)::int from job_photos where job_id = pg_temp.job(1)), 0, 'a held photo is not shown to workers');
select throws_ok($$ select decide_photo(pg_temp.job(731), true, 'I want to see it') $$, '42501', 'not_allowed', 'and only staff decide');
select pg_temp.as_user('t', 'aal2');
select ok(pg_temp.opens(pg_temp.job(731)::text), 'staff open a photo they have to judge');
select decide_photo(pg_temp.job(731), true, 'It is a hedge trimmer');
select ok(not pg_temp.opens(pg_temp.job(731)::text), 'and no others');
select staff_job(pg_temp.job(1), 'Customer asked about a photo');
select ok(pg_temp.opens(pg_temp.job(731)::text), 'until they open the job and say why');
select pg_temp.as_user('c');
select is((select count(*)::int from job_photos where job_id = pg_temp.job(1)), 1, 'then they see it');
select pg_temp.as_server();
select is_empty($$ select 1 from job_photos where id = pg_temp.job(732) $$, 'a refused photo leaves nothing');

-- Staff
select pg_temp.as_user('t');
select throws_ok($$ select staff_home() $$, '42501', 'not_allowed', 'staff need the second factor');
select is(my_staff_roles(), array['trust'], 'but can learn that they are staff');
select pg_temp.as_user('a', 'aal2');
select is(my_staff_roles(), '{}', 'a member is not');
select throws_ok(format('select %s', f), '42501', 'not_allowed', f || ' refuses a member') from unnest(array[
  'staff_home()', 'staff_concerns()', 'close_concern(1, ''long enough reason'')', 'staff_find_members(''ana'')', 'staff_member(pg_temp.id(''b''), ''long enough'')',
  'take_down_job(pg_temp.job(1), ''long enough'')', 'take_down_words(''name'', pg_temp.id(''b''), ''long enough'')', 'decide_review(pg_temp.job(1), pg_temp.id(''b''), true, ''long enough'')',
  'suspend_member(pg_temp.id(''b''), ''long enough reason'')', 'restore_member(pg_temp.id(''b''), ''long enough reason'')', 'staff_checks()',
  'decide_check(pg_temp.id(''b''), ''identity'', true, ''long enough'')', 'staff_licenses()', 'staff_rules()', 'save_rule(''MI'', ''electrical'', null, false, null, ''https://x.gov'')',
  'decide_rule(1, true, true)', 'staff_jobs()', 'staff_job(pg_temp.job(2), ''long enough'')', 'remove_review(pg_temp.job(2), pg_temp.id(''b''), ''hate'', ''long enough'')',
  'staff_money()', 'decide_approval(pg_temp.job(1), true)', 'staff_settings()', 'save_setting(''commission_bps'', ''0'')', 'save_flag(''childcare'', null, null, true)', 'staff_catalog()',
  'save_service(''x-y'', ''{"questions": []}'')', 'save_category(''x-y'', ''Name'', 1, true)', 'staff_words()', 'save_words(true, null, ''abc'', ''5'', ''x'')', 'staff_team()',
  'save_staff(''a@example.com'', ''owner'', true)', 'staff_audit()', 'refund_payment(pg_temp.job(1), 1, ''long enough'')', 'retry_money(pg_temp.job(1))', 'retry_refund(pg_temp.job(1))']) f;
select pg_temp.as_user('f', 'aal2');
select throws_ok($$ select staff_checks() $$, '42501', 'not_allowed', 'finance does not read checks');
select throws_ok($$ select save_flag('childcare', null, null, true) $$, '42501', 'not_allowed', 'or open childcare');
select throws_ok($$ select save_setting('commission_bps', '20000') $$, 'P0001', 'bad_value', 'a commission over 100% is refused');
select save_setting('commission_bps', '1400');
select throws_ok($$ select save_setting('second_approver_cents', '99999999') $$, '42501', 'not_allowed', 'whoever sends refunds does not decide which need a second person');
select throws_ok($$ select staff_member(pg_temp.id('a'), 'why') $$, 'P0001', 'reason_required', 'reading about a person needs a reason');
select is(staff_member(pg_temp.id('a'), 'Customer called about a refund') ->> 'email', 'a-trust@example.com', 'with one it opens');
select pg_temp.as_user('o', 'aal2');
select is((staff_audit(null, 'read_member') -> 0 -> 'after' ->> 'reason'), 'Customer called about a refund', 'and is on record');
select is((staff_audit(null, 'settings:commission_bps') -> 0 -> 'after' ->> 'value'), '1400', 'like every setting change');
select throws_ok($$ select save_staff('o-trust@example.com', 'owner', false) $$, 'P0001', 'last_owner', 'the last owner stays');
select save_staff('d-trust@example.com', 'support', true);
select save_flag('childcare', 'MI', null, true);
select throws_ok($$ select save_words(true, null, '.*', '5', 'All of it') $$, 'P0001', 'bad_value', 'a word rule that stops everything is refused');
select throws_ok($$ select save_words(true, null, '(oops', '5', 'Broken') $$, 'P0001', 'bad_value', 'and a broken one');
select lives_ok($$ select save_words(true, null, 'moonshine', '5', 'Alcohol making') $$, 'a good one is saved');
select save_service('test-new-thing', '{"category_id":"lawn-garden","name":"Polish garden gnomes","synonyms":["gnome"],"tier":1,"pricing":["fixed"],"questions":[],"photos":[],"enabled":true}');
select is(jsonb_array_length(staff_catalog('gnomes') -> 'services'), 1, 'and a new service');
select throws_ok($$ select save_service('test-new-thing', '{"category_id":"lawn-garden","name":"Polish garden gnomes","synonyms":[],"tier":5,"pricing":["fixed"],"questions":[],"photos":[],"enabled":true}') $$, '23514', null, 'nobody can add prohibited work');
select ok(jsonb_array_length(staff_concerns()) > 0 and jsonb_array_length(staff_jobs()) > 0 and staff_job(pg_temp.job(2), 'Looking into a report') ? 'messages' and staff_home() ? 'numbers'
  and staff_settings() ? 'flags' and staff_words() ? 'jobs' and staff_rules() ? 'trades' and staff_money() ? 'balances' and jsonb_array_length(staff_team()) = 4
  and jsonb_array_length(staff_find_members('ben ex')) >= 1, 'every page has something to show');

select pg_temp.as_user('t', 'aal2');
select throws_ok($$ select save_service('t-home', '{"category_id":"lawn-garden","name":"Test home work","synonyms":[],"tier":1,"pricing":["fixed"],"questions":[],"photos":[],"enabled":true}') $$,
  '42501', 'not_allowed', 'only an owner makes work easier to get into');
select throws_ok($$ select save_service('t-sit', '{"category_id":"lawn-garden","name":"Babysit for an evening","synonyms":[],"tier":1,"pricing":["fixed"],"questions":[],"photos":[],"enabled":true}') $$,
  '42501', 'not_allowed', 'or adds gated work under a lower tier');
select lives_ok($$ select save_service('t-home', '{"category_id":"lawn-garden","name":"Test home work","synonyms":[],"tier":3,"trade":"electrical","pricing":["fixed","offers"],"questions":[],"photos":[],"enabled":true}') $$, 'anyone on trust may make it stricter');
select staff_find_members('b-trust@example.com');
select take_down_words('name', pg_temp.id('c'), 'The name is a slur');
select pg_temp.as_server();
select isnt_empty($$ select 1 from private.audit_log where action = 'find_member' and target = 'accounts:' || pg_temp.id('b') $$, 'looking someone up by email is written down');
select is((select display_name from profiles where user_id = pg_temp.id('c')), null, 'a name that breaks the rules goes');
update profiles set display_name = 'Cy Example' where user_id = pg_temp.id('c');
select pg_temp.as_user('a');
select pg_temp.post(5);
select pg_temp.as_user('t', 'aal2');
select take_down_job(pg_temp.job(5), 'It is an advert for a shop');
select pg_temp.as_server();
select is((select state from jobs where id = pg_temp.job(5)), 'cancelled', 'and so does a job');

-- Suspending
select pg_temp.booked(3, 'b', 'in_progress');
select pg_temp.as_user('t', 'aal2');
select suspend_member(pg_temp.id('b'), 'Threatened a customer in chat');
select pg_temp.as_server();
select results_eq($$ select state, worker_id from jobs where id in (pg_temp.job(2), pg_temp.job(3)) order by id $$, $$ values ('open', null::uuid), ('in_progress', pg_temp.id('b')) $$,
  'a booked job goes back to others, and one under way can be finished');
select pg_temp.as_user('b');
select throws_ok($$ select submit_job(pg_temp.job(3), 'I will kill you') $$, 'P0001', 'not_said_here', 'a threat does not go in a note either');
select lives_ok($$ select submit_job(pg_temp.job(3), 'Done. Call me on 248-555-0199') $$, 'by the worker who started it');
select ok((select note from job_events where job_id = pg_temp.job(3) and action = 'submit') like '%[number removed]', 'without the number');
select pg_temp.as_user('b', 'aal1', true);
select lives_ok($$ select may_set_up_payouts() $$, 'who can still say where to send what they earned');
select throws_ok($$ select post_job(pg_temp.job(4), 't-mow', '', '', '{}', pg_temp.job(901), '', now(), now() + interval '4 hours', 'fixed', 4000, null, false, '{}') $$, null, null, 'who can start nothing new');

-- Closing an account
select pg_temp.as_user('a');
select throws_ok($$ select close_account() $$, '42501', 'sign_in_again', 'deleting needs a fresh sign-in');
select throws_ok($$ select my_data() $$, '42501', 'sign_in_again', 'and so does a copy of your data');
select pg_temp.as_user('a', 'aal1', true);
select throws_ok($$ select close_account() $$, 'P0001', 'jobs_open', 'not with work under way');
select ok(my_data() -> 'account' ->> 'email' = 'a-trust@example.com' and jsonb_array_length(my_data() -> 'jobs') = 4 and my_data() ?& array['photos', 'refunds', 'jobs_you_shared', 'phones_you_used'] and my_data()::text not like '%b-trust@example.com%'
  and my_data()::text not like '%Ben Example%', 'the copy has their own data and nobody else''s name');
select approve_job(pg_temp.job(3));
select leave_review(pg_temp.job(3), 1, 'They said I will kill you');
select pg_temp.as_server();
select results_eq($$ select stars, body from reviews where job_id = pg_temp.job(3) $$, $$ values (1::smallint, '') $$, 'the stars count at once');
select pg_temp.as_user('t', 'aal2');
select is((select c ->> 'detail' from jsonb_array_elements(staff_concerns()) c where c ->> 'kind' = 'review_words'), 'They said I will kill you', 'and a person reads the words');
select throws_ok($$ select decide_review(pg_temp.job(3), pg_temp.id('a'), false, 'It is a bad review') $$, 'P0001', 'reason_required', 'words stay out only for a rule they break');
select decide_review(pg_temp.job(3), pg_temp.id('a'), true, 'A true account of a threat');
select pg_temp.as_server();
select is((select body from reviews where job_id = pg_temp.job(3)), 'They said I will kill you', 'which are shown when they are an account of one');
update reviews set shown_at = now() where job_id = pg_temp.job(3);
select set_config('test.review', (select id::text from reviews where job_id = pg_temp.job(3)), true);
select pg_temp.as_user('d');
select lives_ok($$ select report(pg_temp.job(725), 'review', 'harassment', '', item => current_setting('test.review')::uuid) $$, 'anyone can report a review they can read');
select is((select job_id from reports where id = pg_temp.job(725)), null, 'and does not learn which job it was');
select pg_temp.as_user('a');
select throws_ok($$ select report(pg_temp.job(726), 'review', 'harassment', '', item => current_setting('test.review')::uuid) $$, 'P0001', 'your_own', 'but not their own');
select pg_temp.as_user('a', 'aal1', true);
select close_account();
select pg_temp.as_server();
select is((select status from accounts where user_id = pg_temp.id('a')), 'closing', 'the account is closing');
select is((select string_agg(state, ',') from jobs where id in (pg_temp.job(1), pg_temp.job(2))), 'cancelled,cancelled', 'open jobs are withdrawn');
select pg_temp.as_user('a');
select keep_account();
select pg_temp.as_server();
select is((select status from accounts where user_id = pg_temp.id('a')), 'active', 'they can change their mind');
select pg_temp.as_user('a', 'aal1', true);
select close_account();
select pg_temp.as_server();
update accounts set closing_at = now() - interval '8 days' where user_id = pg_temp.id('a');
select private.erase_due();
select is((select status from accounts where user_id = pg_temp.id('a')), 'closing', 'nothing goes while a customer could still dispute or money is moving');
set local session_replication_role = replica;
update jobs set completed_at = now() - interval '10 days' where customer_id = pg_temp.id('a');
update payments set state = 'cancelled', goal = 'void' where customer_id = pg_temp.id('a');
update earnings set state = 'cancelled' where worker_id = pg_temp.id('b');
update private.money_ops set state = 'done' where state <> 'done';
set local session_replication_role = origin;
select private.erase_due();
select is((select status from accounts where user_id = pg_temp.id('a')), 'closing', 'nor while a report about them is open');
update private.concerns set at = now() - interval '31 days' where member_id = pg_temp.id('a');
select private.erase_due();
select is((select status from accounts where user_id = pg_temp.id('a')), 'erased', 'then it goes');
select is_empty($$ select 1 from auth.users where id = pg_temp.id('a') and (email like '%trust%' or phone is not null) $$, 'the email and phone number');
select is_empty($$ select 1 from addresses where user_id = pg_temp.id('a') union all select 1 from job_addresses a join jobs j on j.id = a.job_id where j.customer_id = pg_temp.id('a')
  union all select 1 from jobs where customer_id = pg_temp.id('a') and details <> '' union all select 1 from profiles where user_id = pg_temp.id('a') and display_name is not null
  union all select 1 from cards where user_id = pg_temp.id('a') and last4 <> '0000' $$, 'the name, addresses, job details, and card');
select isnt_empty($$ select 1 from jobs where id = pg_temp.job(3) and price_cents = 4000 $$, 'what the job cost stays');
select isnt_empty($$ select 1 from private.erasures where kind = 'photo' and ref = pg_temp.job(731)::text $$, 'files outside the database are listed for removal');
select throws_ok($$ select claim_erasures('wrong') $$, '42501', null, 'which only the server does');
select pg_temp.as_user('b', 'aal1', true);
select close_account();
select pg_temp.as_server();
update accounts set closing_at = now() - interval '8 days' where user_id = pg_temp.id('b');
update private.concerns set closed_at = now() where member_id = pg_temp.id('b');
select private.erase_due();
select is((select status from accounts where user_id = pg_temp.id('b')), 'erased', 'a suspended worker can delete their account too');
select is_empty($$ select 1 from private.persons where user_id = pg_temp.id('b') $$, 'which erases who they are');
select results_eq($$ select kind, why from private.kept_out where member_id = pg_temp.id('b') order by kind $$, $$ values ('email', 'suspended'), ('person', 'suspended'), ('phone', 'suspended') $$,
  'and leaves only scrambled keys');
select is_empty($$ select 1 from private.kept_out where key ilike '%trust%' or key like '%555%030%' $$, 'which say nothing by themselves');
insert into auth.users (id, email, email_confirmed_at) values (pg_temp.id('g'), 'B-trust@example.com', now()), (pg_temp.id('h'), 'h-trust@example.com', now());
select is((select status from accounts where user_id = pg_temp.id('g')), 'suspended', 'the same email address does not start again');
update auth.users set phone = '15555550302', phone_confirmed_at = now() where id = pg_temp.id('h');
select is((select status from accounts where user_id = pg_temp.id('h')), 'active', 'the same phone number may be someone new');
select is((select urgent from private.concerns where kind = 'came_back' and member_id = pg_temp.id('h')), true, 'so a person looks');

-- Leaving while owing us money
create or replace function private.still_owed(worker uuid) returns bigint language sql stable security definer set search_path = '' as $$ select 500::bigint $$;
select private.erase_member(pg_temp.id('c'));
select results_eq($$ select kind, why from private.kept_out where member_id = pg_temp.id('c') $$, $$ values ('person', 'owes') $$, 'someone who owes us can leave, and is recognized if they come back');

-- Ending Sign in with Apple, and guests who ask too much
select pg_temp.as_user('b');
select throws_ok($$ select keep_apple(pg_temp.id('b'), 'x') $$, '42501', null, 'only our server keeps what ends a link with Apple');
select throws_ok($$ select * from private.apple_links $$, '42501', null, 'and nobody reads it');
reset role;
select keep_apple(pg_temp.id('b'), 'token-1');
select keep_apple(pg_temp.id('b'), 'token-2');
delete from private.erasures;
select private.erase_member(pg_temp.id('b'));
select is((select ref from private.erasures where kind = 'apple'), 'token-2', 'deleting the account ends the link');
select is_empty($$ select 1 from private.apple_links where user_id = pg_temp.id('b') $$, 'and our copy goes');
select finish_erasure((select id from private.erasures where kind = 'apple'));
select is((select ref from private.erasures where kind = 'apple'), '', 'everywhere');
update settings set value = '2' where key = 'lookups_per_hour';
select set_config('request.jwt.claims', '', true), set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9","x-forwarded-for":"1.1.1.1"}', true);
set local role anon;
select lives_ok($$ select * from find_workers('48220') $$, 'a guest can look around');
select lives_ok($$ select * from worker_page(pg_temp.id('b'), '48220') $$, 'and open a page');
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9","x-forwarded-for":"2.2.2.2"}', true);
select throws_ok($$ select * from find_workers('48220') $$, 'P0001', 'too_many', 'but not without end, whatever address they claim');
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.10"}', true);
select lives_ok($$ select * from find_workers('48220') $$, 'and it stops nobody else');
select set_config('request.headers', '{"cf-connecting-ip":"2001:db8:1:2::1"}', true);
select lives_ok($$ select * from find_workers('48220') $$, 'one of its addresses');
select set_config('request.headers', '{"cf-connecting-ip":"2001:db8:1:2::2"}', true);
select lives_ok($$ select * from find_workers('48220') $$, 'one of its addresses');
select set_config('request.headers', '{"cf-connecting-ip":"2001:db8:1:2:ffff::3"}', true);
select throws_ok($$ select * from find_workers('48220') $$, 'P0001', 'too_many', 'a home with many addresses counts once');
reset role;
-- The stores' reviewers
insert into private.review_members values (pg_temp.id('c'));
insert into verifications (user_id, kind, status) values (pg_temp.id('c'), 'identity', 'passed') on conflict (user_id, kind) do update set status = 'passed', recheck_by = null;
insert into worker_profiles (user_id, state, zip, status) values (pg_temp.id('c'), 'MI', '48220', 'active') on conflict (user_id) do update set status = 'active';
select note_phone(gen_random_uuid(), pg_temp.id('c'), 'ios', false), note_phone(gen_random_uuid(), pg_temp.id('c'), 'android', false);
select is((select recheck_by from verifications where user_id = pg_temp.id('c') and kind = 'identity'), null, 'a reviewer''s next phone asks for no face');
select * from finish();
rollback;
