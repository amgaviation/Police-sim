begin;
set local search_path = public, extensions;
select plan(53);

-- Three members: Ana hires, Ben works, Cy is unrelated.
insert into auth.users (id, email, phone, phone_confirmed_at) values
  ('00000000-0000-4000-8000-00000000000a', 'ana@example.com', null, null),
  ('00000000-0000-4000-8000-00000000000b', 'ben@example.com', '15555550102', now()),
  ('00000000-0000-4000-8000-00000000000c', 'cy@example.com', null, null);
insert into public.categories (id, name, position) values ('t-yard', 'Test yard', 900), ('childcare', 'Childcare', 901)
  on conflict (id) do nothing;
insert into public.services (id, category_id, name, tier, trade, pricing, questions) values
  ('t-open', 't-yard', 'Test open work', 1, null, '{fixed,offers}', '[]'),
  ('t-home', 't-yard', 'Test home work', 2, null, '{fixed}', '[]'),
  ('t-wire', 't-yard', 'Test wiring work', 3, 'electrical', '{hourly}', '[]'),
  ('t-kids', 'childcare', 'Test gated work', 4, null, '{hourly}', '[]');

create function pg_temp.as_user(who text, level text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', '00000000-0000-4000-8000-00000000000' || who, 'role', 'authenticated', 'aal', level)::text, true);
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
create function pg_temp.id(who text) returns uuid language sql as $$ select ('00000000-0000-4000-8000-00000000000' || who)::uuid $$;
grant execute on function pg_temp.as_user, pg_temp.as_guest, pg_temp.as_server, pg_temp.id to public;

select is((select count(*)::int from accounts where user_id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('c'))), 3,
  'signing up creates an account');

-- Accounts and profiles
select pg_temp.as_user('a');
select is((select count(*)::int from accounts), 1, 'a member sees only their own account');
select is((select count(*)::int from profiles where user_id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('c'))), 1, 'a member sees no profile of someone who is not a worker');
select throws_ok($$ update accounts set status = 'active' $$, '42501', null, 'a member cannot write their account status');
select lives_ok($$ select agree('2026-12-25') $$, 'a member confirms they are an adult and agrees to the terms');
select lives_ok($$ update profiles set display_name = 'Ana' $$, 'a member names themselves');
update profiles set display_name = 'Hacked' where user_id = pg_temp.id('b');
select pg_temp.as_server();
select is((select display_name from profiles where user_id = pg_temp.id('b')), null, 'a member cannot rename someone else');

-- Addresses
select pg_temp.as_user('a');
select lives_ok($$ insert into addresses (label, line1, city, state, zip) values ('Home', '1 Test St', 'Testville', 'MI', '48220') $$,
  'a member saves an address');
select throws_ok($$ insert into addresses (user_id, label, line1, city, state, zip) values (pg_temp.id('b'), 'x', '1 Test St', 'Testville', 'MI', '48220') $$,
  '42501', null, 'a member cannot save an address for someone else');
select throws_ok($$ update addresses set location = null $$, '42501', null, 'a member cannot set the map point');
select pg_temp.as_user('b');
select is((select count(*)::int from addresses), 0, 'another member cannot read the address');
update addresses set city = 'Elsewhere';
delete from addresses;
select pg_temp.as_guest();
select throws_ok($$ select 1 from addresses $$, '42501', null, 'a guest cannot read addresses');
select pg_temp.as_server();
select is((select city from addresses where user_id = pg_temp.id('a')), 'Testville', 'another member cannot change or delete the address');

-- Becoming a worker
select pg_temp.as_user('b');
select agree('2026-12-25');
select agree('2026-12-25', true);
update profiles set display_name = 'Ben';
insert into worker_profiles (state, zip) values ('MI', '48220');
select throws_ok($$ update worker_profiles set status = 'active' $$, '42501', null, 'a worker cannot switch themselves live');
select throws_ok($$ insert into worker_services (service_id, pricing, rate_cents, qualified_until) values ('t-open', 'fixed', 4500, 'infinity') $$,
  '42501', null, 'a worker cannot mark themselves qualified');
select throws_ok($$ insert into worker_services (service_id, pricing, rate_cents) values ('t-open', 'hourly', 4500) $$,
  '23514', 'pricing_not_allowed', 'a price type the service does not allow is refused');
insert into worker_services (service_id, pricing, rate_cents) values
  ('t-open', 'fixed', 4500), ('t-home', 'fixed', 6000), ('t-wire', 'hourly', 9000), ('t-kids', 'hourly', 2500);
select throws_ok($$ select go_live() $$, 'P0001', 'no_qualified_service', 'an unverified worker cannot go live');
select throws_ok($$ insert into verifications (user_id, kind, status) values (pg_temp.id('b'), 'identity', 'passed') $$,
  '42501', null, 'a worker cannot verify themselves');
select throws_ok($$ insert into worker_licenses (trade, state, number, expires_on, status) values ('electrical', 'MI', 'E-100', '2099-01-01', 'approved') $$,
  '42501', null, 'a worker cannot approve their own license');

-- Risk tiers
select pg_temp.as_server();
create function pg_temp.may() returns text language sql as $$
  select coalesce(string_agg(service_id, ',' order by service_id), '') from worker_services
  where worker_id = pg_temp.id('b') and qualified_until > now() $$;
insert into verifications (user_id, kind, status) values (pg_temp.id('b'), 'identity', 'passed');
select is(pg_temp.may(), 't-open', 'an ID check opens tier 1 only');
insert into verifications (user_id, kind, status, expires_at) values (pg_temp.id('b'), 'background', 'passed', now() + interval '1 year');
select is(pg_temp.may(), 't-home,t-open', 'a background check adds tier 2');
select pg_temp.as_user('b');
insert into worker_licenses (trade, state, number, expires_on) values ('electrical', 'MI', 'E-100', '2099-01-01');
select pg_temp.as_server();
update worker_licenses set status = 'approved';
select is(pg_temp.may(), 't-home,t-open', 'a license with no approved state rule stays blocked');
insert into license_rules (state, trade, license_required, license_name, source_url) values ('MI', 'electrical', true, 'Test license', 'https://example.gov/rule');
select is(pg_temp.may(), 't-home,t-open', 'an unconfirmed rule unblocks nothing');
update license_rules set status = 'approved', reviewed_by = pg_temp.id('c'), reviewed_at = now() where state = 'MI' and trade = 'electrical';
select is(pg_temp.may(), 't-home,t-open,t-wire', 'an approved rule and license add tier 3');
update worker_licenses set expires_on = current_date - 2;
select is(pg_temp.may(), 't-home,t-open', 'an expired license removes tier 3');
insert into feature_flags (key, state, enabled) values ('childcare', 'MI', true);
select is(pg_temp.may(), 't-home,t-kids,t-open', 'tier 4 works only where it is switched on');
insert into feature_flags (key, state, zip, enabled) values ('childcare', 'MI', '48220', false);
select is(pg_temp.may(), 't-home,t-open', 'a ZIP switch beats the state switch');
select throws_ok($$ insert into license_rules (state, trade, license_required, license_name, source_url) values ('MI', 'plumbing', true, 'x', 'no source') $$,
  '23514', null, 'a rule needs an official source link');
select throws_ok($$ insert into license_rules (state, trade, license_required, license_name, source_url, status) values ('MI', 'plumbing', true, 'x', 'https://example.gov', 'approved') $$,
  '23514', null, 'a rule cannot be approved without a reviewer');

-- What others see
select pg_temp.as_guest();
select is((select count(*)::int from worker_profiles where user_id = pg_temp.id('b')), 0, 'a draft worker is hidden');
select pg_temp.as_user('b');
select lives_ok($$ select go_live() $$, 'a qualified worker goes live');
select pg_temp.as_guest();
select is((select p.display_name from profiles p join worker_profiles w using (user_id) where user_id = pg_temp.id('b')), 'Ben', 'a guest sees a live worker');
select is((select string_agg(service_id, ',' order by service_id) from worker_services where worker_id = pg_temp.id('b')), 't-home,t-open',
  'a guest sees only services the worker may do');
select throws_ok($$ select zip from worker_profiles $$, '42501', null, 'nobody else can read a worker''s ZIP code');
select throws_ok($$ select location from worker_profiles $$, '42501', null, 'nobody else can read a worker''s map point');
select pg_temp.as_user('a');
select is((select count(*)::int from verifications) + (select count(*)::int from worker_licenses), 0, 'checks and licenses are private');
update worker_services set rate_cents = 100 where worker_id = pg_temp.id('b');
insert into worker_profiles (state, zip) values ('MI', '48220');
select pg_temp.as_server();
select is((select min(rate_cents) from worker_services where worker_id = pg_temp.id('b')), 2500, 'a member cannot change another worker''s rates');
update accounts set status = 'suspended' where user_id = pg_temp.id('b');
select is(pg_temp.may(), '', 'a suspended worker may do nothing');
select pg_temp.as_guest();
select is_empty($$ select 1 from worker_profiles where user_id = pg_temp.id('b') $$, 'a suspended worker''s profile is hidden');
select is_empty($$ select 1 from profiles where user_id = pg_temp.id('b') $$, 'and so is their name');
select throws_ok($$ select qualified_until from worker_services $$, '42501', null, 'nobody else sees when a check runs out');
select pg_temp.as_server();
update accounts set status = 'active' where user_id = pg_temp.id('b');
select is((select status from worker_profiles where user_id = pg_temp.id('b')), 'draft', 'a restored worker goes live again themselves');
insert into feature_flags (key, state, enabled) values ('t-yard', 'MI', false);
select is(pg_temp.may(), '', 'switching a category off in a state stops the work there');
delete from feature_flags where key = 't-yard';
select isnt(pg_temp.may(), '', 'switching it back on restores it');
update services set pricing = '{offers}' where id = 't-home';
select lives_ok($$ update accounts set status = 'suspended' where user_id = pg_temp.id('b') $$, 'an old price type never blocks a suspension');
select lives_ok($$ insert into feature_flags (key, enabled) values ('t-other', true) $$, 'or a change of settings');
update worker_profiles set location = extensions.st_point(-83, 42) where user_id = pg_temp.id('b');
update worker_profiles set zip = '90001', state = 'CA' where user_id = pg_temp.id('b');
select is((select location from worker_profiles where user_id = pg_temp.id('b')),
  (select private.blurred(point, pg_temp.id('b') || '90001') from private.zip_place('90001')),
  'moving moves the map point to the new ZIP code');
select lives_ok($$ delete from auth.users where id = pg_temp.id('b') $$, 'a worker with checks and services can be deleted');
select is_empty($$ select 1 from worker_services where worker_id = pg_temp.id('b') $$, 'and their services go too');

-- Staff and the audit log
insert into private.staff values (pg_temp.id('c'), 'trust');
select throws_ok($$ update private.audit_log set action = 'x' $$, '42501', 'append_only', 'the audit log cannot be edited');
select throws_ok($$ delete from private.audit_log $$, '42501', 'append_only', 'the audit log cannot be deleted');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('c'), 'aal', 'aal1')::text, true);
select throws_ok($$ select private.require_staff('trust') $$, '42501', 'not_allowed', 'staff without a second factor are refused');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('c'), 'aal', 'aal2', 'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true);
select is(private.require_staff('trust'), pg_temp.id('c'), 'staff with a second factor are let in');

select * from finish();
rollback;
