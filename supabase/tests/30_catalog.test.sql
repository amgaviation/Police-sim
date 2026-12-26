begin;
set local search_path = public, extensions;
select plan(38);

select ok((select count(*) from services) >= 600, 'at least 600 services');
select ok((select count(*) from categories) >= 28, 'at least 28 categories');

-- A guest types plain words and finds the right job near the top.
select set_config('role', 'anon', true);
create temp table asked (said text, wanted text);
insert into asked values
  ('my sink is leaking', 'fix-leaking-sink'),
  ('toilet wont stop running', 'fix-running-toilet'),
  ('take my trash out', 'trash-bins-out-back'),
  ('cut the grass', 'mow-lawn'),
  ('plow my driveway', 'plow-driveway'),
  ('snow removal', 'plow-driveway'),
  ('walk my dog', 'walk-dog'),
  ('car wont start', 'diagnose-no-start'),
  ('ac not cooling', 'repair-central-ac'),
  ('mount my tv', 'mount-tv'),
  ('locked out of my house', 'unlock-house'),
  ('wifi keeps dropping', 'fix-home-wifi'),
  ('gutters clogged', 'clean-gutters'),
  ('tire is flat', 'patch-car-tire'),
  ('help me move a couch', 'move-heavy-item'),
  ('get rid of junk', 'haul-junk'),
  ('clean my house', 'clean-home'),
  ('outlet not working', 'repair-dead-outlet'),
  ('pool is green', 'clear-green-pool'),
  ('piano lessons', 'teach-piano'),
  ('hem my pants', 'hem-pants'),
  ('plumming clogged drain', 'unclog-sink'),
  ('drywal hole', 'patch-drywall'),
  ('bugs in my house', 'treat-indoor-bugs'),
  ('mouse in kitchen', 'clear-mice-rats'),
  ('put together ikea furniture', 'assemble-flat-pack-furniture');
select ok(wanted in (select id from search_services(said, 5)), said || ' finds ' || wanted) from asked;

select is_empty($$ select id from search_services('babysitter', 50) where tier = 4 $$, 'childcare is hidden until it is switched on');
select is_empty($$ select 1 from categories where id in ('childcare', 'senior-help') $$, 'gated categories are hidden');
select is_empty($$ select 1 from search_services('zzqxv') $$, 'nonsense finds nothing');
select is_empty($$ select 1 from search_services('') $$, 'an empty search finds nothing');
select lives_ok($$ select * from search_services(''' & | ! ( :* <->') $$, 'search symbols do no harm');
select cmp_ok((select count(*)::int from search_services('clean', 100000)), '<=', 50, 'a search returns at most 50');
select set_config('role', 'postgres', true);
insert into feature_flags (key, state, enabled) values ('snow-ice', 'MI', false);
insert into feature_flags (key, state, enabled) values ('childcare', 'OH', true);
select set_config('role', 'anon', true);
select isnt_empty($$ select 1 from search_services('plow my driveway') $$, 'switching a category off in one state leaves it on elsewhere');
select isnt_empty($$ select 1 from services where id = 'infant-sitter' $$, 'childcare shows once it is on somewhere');
select is_empty($$ select 1 from services where id = 'school-pickup' $$, 'driving children also needs passenger transport');
select throws_ok($$ update services set tier = 1 $$, '42501', null, 'a guest cannot change the catalog');
select * from finish();
rollback;
