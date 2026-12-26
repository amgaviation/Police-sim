-- Work that comes back: on a schedule, or when the weather calls for it.
-- A plan makes an ordinary job for each visit, so every visit is priced, paid, approved, and reviewed on its own.

insert into public.settings (key, value, about) values
  ('visit_skip_hours', '2', 'Hours after a plan books a visit in which the customer can cancel it free, even if it is close.'),
  ('plan_ahead_days', '7', 'Days ahead a repeating plan books its visits.'),
  ('storm_lead_hours', '12', 'Hours before a storm ends when a weather visit is booked for after it.'),
  ('storm_off_percent', '80', 'A weather visit is called off when the estimate falls below this share of what the customer asked for.');
insert into public.settings (key, value, about, shown) values
  ('storm_gap_hours', '6', 'Dry hours after which more snow or rain counts as another storm.', false),
  ('weather_stale_hours', '14', 'A forecast older than this many hours starts no visits.', false),
  ('plans_per_member', '20', 'Plans one member can have running.', false);

-- What kinds of weather make sense for each kind of work.
alter table public.categories add column weather text[] not null default '{}' check (weather <@ array['snow', 'rain', 'wind', 'freeze']);
update public.categories set weather = '{snow,freeze}' where id = 'snow-ice';
update public.categories set weather = '{wind,rain,freeze}' where id = 'lawn-garden';
update public.categories set weather = '{rain,wind,snow}' where id = 'exterior';
update public.categories set weather = '{wind,rain,freeze}' where id = 'pools';
update public.categories set weather = '{wind,snow,freeze}' where id = 'rental-care';

create table public.plans (
  -- Chosen by the phone, so sending it twice makes one plan.
  id uuid primary key,
  customer_id uuid not null references auth.users on delete cascade,
  service_id text not null references public.services,
  title text not null,
  details text not null default '' check (length(details) <= 1000),
  answers jsonb not null default '{}',
  -- The saved place itself, so correcting an address corrects every later visit.
  address_id uuid not null references public.addresses on delete restrict,
  access_notes text check (length(access_notes) <= 500),
  zip public.us_zip not null,
  time_zone text not null,
  -- For each visit. The total for hourly work is the rate times the hours.
  pricing text not null check (pricing in ('fixed', 'hourly', 'per_visit')),
  price_cents int not null check (price_cents between 500 and 5000000),
  hours numeric(4, 1) check (hours between 0.5 and 24),
  fee_cents int not null check (fee_cents >= 0),
  minutes int not null check (minutes between 15 and 1440),
  -- For visits nobody is lined up for: the first person who says yes gets it, or the customer picks.
  first_come boolean not null default false,
  -- Others may step in when the regular person can't make it.
  backup boolean not null default false,
  -- Who does it every time, once they agreed. Until then they are only asked.
  worker_id uuid references auth.users on delete set null,
  asked_id uuid references auth.users on delete set null,
  kind text not null check (kind in ('repeat', 'weather')),
  every_weeks smallint check (every_weeks between 1 and 8),
  weekdays smallint[] check (cardinality(weekdays) between 1 and 7 and weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),
  first_day date,
  last_day date,
  -- When someone arrives, on the clock at the address. The same twice means an exact time.
  from_time time,
  to_time time,
  weather text check (weather in ('snow', 'rain', 'wind', 'freeze')),
  -- Inches of snow or rain, miles an hour of wind, or degrees Fahrenheit.
  amount numeric(5, 1),
  monthly_limit smallint check (monthly_limit between 1 and 15),
  finish_hours smallint check (finish_hours between 2 and 24),
  state text not null check (state in ('asked', 'on', 'paused', 'ended')),
  -- Why it stopped, when it was not the customer.
  paused_for text check (paused_for in ('customer', 'declined', 'card', 'account', 'terms', 'place', 'price', 'service', 'other')),
  -- When its visits were last looked at.
  ran_at timestamptz,
  sent_hash text not null,
  created_at timestamptz not null default now(),
  state_since timestamptz not null default now(),
  check (kind <> 'repeat' or (every_weeks is not null and weekdays is not null and first_day is not null and from_time is not null and to_time is not null and from_time <= to_time)),
  check (kind <> 'weather' or (weather is not null and amount is not null and monthly_limit is not null and finish_hours is not null)),
  check (last_day >= first_day),
  check (worker_id <> customer_id and asked_id <> customer_id)
);
create index on public.plans (customer_id);
create index on public.plans (worker_id);
create index on public.plans (asked_id);
create index on public.plans (address_id);
create index on public.plans (service_id);
create index on public.plans (kind, zip) where state = 'on';
create index on public.plans (kind, ran_at) where state = 'on';
alter table public.plans enable row level security;
-- Workers read theirs through work_plans(), which leaves out the address and how to get in.
create policy "customers read their plans" on public.plans for select to authenticated using (customer_id = (select auth.uid()));
grant select (id, customer_id, service_id, title, details, answers, address_id, access_notes, zip, time_zone, pricing, price_cents, hours, fee_cents, minutes,
  first_come, backup, worker_id, asked_id, kind, every_weeks, weekdays, first_day, last_day, from_time, to_time, weather, amount, monthly_limit, finish_hours,
  state, paused_for, created_at) on public.plans to authenticated;
grant select on public.plans to service_role;

alter table public.jobs add foreign key (plan_id) references public.plans on delete set null;
create index on public.jobs (plan_id);

create function private.keep_place() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.plans p where p.address_id = old.id and p.state <> 'ended') then perform private.fail('place_in_plan'); end if;
  delete from public.plans p where p.address_id = old.id;
  return old;
end $$;
create trigger keep_place before delete on public.addresses for each row execute function private.keep_place();
-- Another ZIP code is another job for the person who agreed: another drive, maybe another state's rules. So they are asked again.
create function private.move_plans() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.plans;
  regular uuid;
begin
  for p in select * from public.plans x where x.address_id = new.id and x.state <> 'ended' order by x.id for update loop
    regular := coalesce(p.worker_id, p.asked_id);
    update public.plans x set zip = new.zip, time_zone = z.time_zone, ran_at = null, worker_id = null, asked_id = null from private.zip_place(new.zip) z where x.id = p.id returning x.* into p;
    -- What nobody took yet was for the old place.
    perform private.clear_visits(p.id, 'customer', p.customer_id);
    if regular is not null then
      if private.could_do(regular, p) then
        update public.plans x set asked_id = regular, state = case when x.state = 'on' then 'asked' else x.state end, state_since = now() where x.id = p.id returning * into p;
        perform private.tell_plan(regular, p, private.first_name(p.customer_id) || ' moved, so look at the new place and say if you''d still do it.');
      else
        update public.plans x set state = 'paused', paused_for = 'declined', state_since = now() where x.id = p.id returning * into p;
        perform private.tell_plan(p.customer_id, p, 'The person you had for this doesn''t work at the new address. Ask someone else, or open it to people nearby.');
        perform private.tell_plan(regular, p, private.first_name(p.customer_id) || ' moved out of your area, so this has ended for you.');
      end if;
      perform private.ping(regular, 'plan', null);
    end if;
    perform private.run_plan(p.id);
  end loop;
  return null;
end $$;
create trigger move_plans after update of zip on public.addresses for each row when (new.zip <> old.zip) execute function private.move_plans();

-- One row for each visit a plan made, or decided not to make.
create table public.plan_visits (
  id bigint generated always as identity primary key,
  plan_id uuid not null references public.plans on delete cascade,
  -- The day of a repeating visit.
  day date,
  -- The stretch of weather it is for.
  storm tstzrange,
  -- What the forecast says it comes to.
  estimate numeric(6, 1),
  job_id uuid references public.jobs on delete set null,
  state text not null check (state in ('made', 'skipped', 'missed', 'called_off', 'over_limit')),
  at timestamptz not null default now(),
  unique (plan_id, day),
  check ((day is null) <> (storm is null)),
  -- One storm, one visit.
  constraint one_visit_a_storm exclude using gist (plan_id with =, storm with &&) where (state <> 'called_off')
);
create index on public.plan_visits (job_id);
alter table public.plan_visits enable row level security;
create policy "customers read their visits" on public.plan_visits for select to authenticated using (exists (
  select 1 from public.plans p where p.id = plan_id and p.customer_id = (select auth.uid())));
grant select on public.plan_visits to authenticated, service_role;

-- Making a plan ---------------------------------------------------------------------------------

create function private.tell_plan(member uuid, p public.plans, words text, pressing boolean default false) returns void
language sql security definer set search_path = '' as $$
  select private.notify(member, 'jobs', p.title, words, '/plan/' || p.id, 'plan:' || p.id, pressing, true,
    about => case when member = p.customer_id then coalesce(p.worker_id, p.asked_id, auth.uid()) else p.customer_id end)
$$;

-- Whether someone could do this work at this place today. The date of each visit is checked again when it is booked.
create function private.could_do(worker uuid, p public.plans) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select exists (select 1 from public.worker_profiles w join public.addresses a on a.id = p.address_id, lateral private.zip_place(a.zip) z
    where w.user_id = worker and w.status = 'active' and worker <> p.customer_id and not private.blocked(worker, p.customer_id)
      and private.qualified_until(worker, p.service_id, a.state, a.zip) is not null
      and extensions.st_dwithin(w.location, z.point, (w.radius_miles + 3) * 1609.344)));
end $$;

-- Who said no, so nobody is asked over and over.
create table private.plan_nos (
  plan_id uuid not null references public.plans on delete cascade,
  worker_id uuid not null references auth.users on delete cascade,
  customer_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now(),
  primary key (plan_id, worker_id)
);
create index on private.plan_nos (worker_id, customer_id);
create index on private.plan_nos (customer_id);
alter table private.plan_nos enable row level security;
create function private.check_asking(worker uuid, p public.plans) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.could_do(worker, p) or not exists (select 1 from public.worker_profiles w where w.user_id = worker and w.accepting) then perform private.fail('worker_not_cleared'); end if;
  if exists (select 1 from private.plan_nos n where n.plan_id = p.id and n.worker_id = worker)
    or (select count(*) from private.plan_nos n where n.worker_id = check_asking.worker and n.customer_id = p.customer_id and n.at > now() - interval '30 days') >= 3 then
    perform private.fail('they_said_no');
  end if;
end $$;

-- terms: what depends on the kind of plan. seen_total is each visit's price with our fee, as the customer's screen showed it.
create function public.make_plan(new_id uuid, service text, details text, answers jsonb, address uuid, access_notes text, pricing text, price int,
  job_hours numeric, first_come boolean, backup boolean, worker uuid, kind text, terms jsonb, seen_total int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  hash text := md5(jsonb_build_array(service, details, answers, address, access_notes, pricing, price, job_hours, first_come, backup, worker, kind, terms)::text);
  svc public.services;
  home public.addresses;
  place record;
  fee int := private.setting_int('customer_fee_cents');
  p public.plans;
  low numeric;
  high numeric;
begin
  perform pg_advisory_xact_lock(hashtextextended(new_id::text, 0));
  select * into p from public.plans where id = new_id;
  if p.id is not null then
    if p.customer_id = me and p.sent_hash = hash then return p.state; end if;
    perform private.fail('already_sent');
  end if;
  if (select count(*) from public.plans x where x.customer_id = me and x.state <> 'ended') >= private.setting_int('plans_per_member') then perform private.fail('too_many'); end if;
  if not private.within_limit('plan:' || me, private.setting_int('posts_per_day'), '1 day') then perform private.fail('too_many'); end if;
  select * into home from public.addresses a where a.id = address and a.user_id = me;
  if home.id is null then perform private.fail('address_required'); end if;
  select * into place from private.zip_place(home.zip);
  if place.point is null or not home.state = any (place.states) then perform private.fail('zip_not_in_state'); end if;
  select * into svc from public.services s where s.id = service;
  if svc.id is null or not private.offered_at(service, home.state, home.zip) then perform private.fail('not_offered_here'); end if;
  -- Each visit is charged without asking again, so there has to be a price and a card from the start.
  if price is null or pricing = 'offers' or not pricing = any (svc.pricing) then perform private.fail('pricing_not_allowed'); end if;
  if (pricing = 'hourly') <> (job_hours is not null) then perform private.fail('bad_price'); end if;
  if price + fee <> seen_total then perform private.fail('price_changed'); end if;
  perform private.check_payer(me, worker);
  perform private.keep_it_here(concat_ws(' . ', details, private.typed_answers(service, answers)), false);
  if private.words_tier(private.typed_answers(service, answers) || ' . ' || coalesce(details, '')) > greatest(3, svc.tier) then perform private.fail('not_allowed'); end if;

  p.id := new_id;
  p.customer_id := me;
  p.service_id := service;
  p.title := svc.name;
  p.details := trim(coalesce(details, ''));
  p.answers := private.check_answers(service, answers);
  p.address_id := home.id;
  p.access_notes := nullif(trim(access_notes), '');
  p.zip := home.zip;
  p.time_zone := place.time_zone;
  p.pricing := pricing;
  p.price_cents := price;
  p.hours := job_hours;
  p.fee_cents := fee;
  p.minutes := coalesce((job_hours * 60)::int, (select s.minutes from public.worker_services s where s.worker_id = worker and s.service_id = service),
    private.setting_int('default_job_minutes'));
  p.first_come := first_come;
  p.backup := backup and worker is not null;
  p.kind := kind;
  p.sent_hash := hash;
  p.created_at := now();
  p.state_since := now();
  if kind = 'repeat' then
    p.every_weeks := (terms ->> 'every_weeks')::int;
    p.weekdays := array(select distinct x::smallint from jsonb_array_elements_text(terms -> 'weekdays') x order by 1);
    p.first_day := (terms ->> 'first_day')::date;
    p.last_day := (terms ->> 'last_day')::date;
    p.from_time := (terms ->> 'from_time')::time;
    p.to_time := (terms ->> 'to_time')::time;
    if p.first_day not between (now() at time zone p.time_zone)::date and current_date + 180 or p.last_day < p.first_day then perform private.fail('bad_time'); end if;
  else
    if not (terms ->> 'weather') = any (select unnest(c.weather) from public.categories c where c.id = svc.category_id) then perform private.fail('bad_weather'); end if;
    p.weather := terms ->> 'weather';
    p.amount := (terms ->> 'amount')::numeric;
    p.monthly_limit := (terms ->> 'monthly_limit')::int;
    p.finish_hours := (terms ->> 'finish_hours')::int;
    select x.low, x.high into low, high from (values ('snow', 1, 24), ('rain', 0.5, 10), ('wind', 25, 90), ('freeze', 0, 36)) x (what, low, high) where x.what = p.weather;
    if p.amount is null or p.amount not between low and high then perform private.fail('bad_weather'); end if;
  end if;
  p.state := case when worker is null then 'on' else 'asked' end;
  p.asked_id := worker;
  insert into public.plans select p.*;
  if worker is not null then
    perform private.check_asking(worker, p);
    perform private.tell_plan(worker, p, private.first_name(me) || ' asks if you''d do this for them every time.');
    perform private.ping(worker, 'plan', null);
  else
    perform private.run_plan(p.id);
  end if;
  return p.state;
exception
  when check_violation or invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format or not_null_violation then
    perform private.fail('bad_plan');
end $$;

create function private.my_plan(plan uuid, side text) returns public.plans
language plpgsql security definer set search_path = '' as $$
declare p public.plans;
begin
  if auth.uid() is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  select * into p from public.plans x where x.id = plan
    and auth.uid() = case side when 'customer' then x.customer_id when 'asked' then x.asked_id else x.worker_id end for update;
  if p.id is null then raise exception 'not_your_job' using errcode = '42501'; end if;
  return p;
end $$;

-- The person asked says yes to every visit at this price, or no to all of it.
create function public.answer_plan(plan uuid, agree boolean, seen_price int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  p public.plans := private.my_plan(plan, 'asked');
  before uuid := p.worker_id;
begin
  if p.state = 'ended' then perform private.fail('plan_gone'); end if;
  if not agree then
    insert into private.plan_nos (plan_id, worker_id, customer_id) values (plan, me, p.customer_id) on conflict do nothing;
    update public.plans x set asked_id = null, state = case when x.state = 'asked' then 'paused' else x.state end,
      paused_for = case when x.state = 'asked' then 'declined' else x.paused_for end, state_since = now() where x.id = plan returning * into p;
    perform private.tell_plan(p.customer_id, p, private.first_name(me) || ' can''t take this on. Ask someone else, or open it to people nearby.');
    perform private.ping(p.customer_id, 'plan', null);
    return;
  end if;
  if seen_price is distinct from p.price_cents then perform private.fail('price_changed'); end if;
  perform private.require_worker(me);
  if not private.could_do(me, p) then perform private.fail('plan_gone'); end if;
  if exists (select 1 from public.cards a join public.cards b on b.fingerprint = a.fingerprint where a.user_id = p.customer_id and b.user_id = me) then perform private.fail('shared_card'); end if;
  update public.plans x set worker_id = me, asked_id = null, state = case when x.state = 'asked' then 'on' else x.state end, state_since = now() where x.id = plan returning * into p;
  perform private.tell_plan(p.customer_id, p, private.first_name(me) || ' will do this for you every time.');
  if before is not null then
    perform private.tell_plan(before, p, private.first_name(p.customer_id) || ' has someone else for this from now on. Visits already booked still stand.');
    perform private.ping(before, 'plan', null);
  end if;
  perform private.ping(p.customer_id, 'plan', null);
  perform private.run_plan(plan);
end $$;

-- Asks someone to do every visit from here on. Until they agree, things go on as they were.
create function public.ask_for_plan(plan uuid, worker uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  p public.plans := private.my_plan(plan, 'customer');
begin
  if p.state = 'ended' then perform private.fail('plan_gone'); end if;
  if p.worker_id = worker or p.asked_id = worker then return; end if;
  if not private.within_limit('plan-ask:' || me, 20, '1 day') then perform private.fail('too_many'); end if;
  perform private.check_asking(worker, p);
  update public.plans x set asked_id = worker, state = case when x.state = 'paused' and x.paused_for = 'declined' then 'asked' else x.state end,
    paused_for = case when x.paused_for = 'declined' then null else x.paused_for end, state_since = now() where x.id = plan returning * into p;
  perform private.tell_plan(worker, p, private.first_name(me) || ' asks if you''d do this for them every time.');
  perform private.ping(worker, 'plan', null);
end $$;

-- The regular person stops. What is already booked stays booked, and is cancelled like any other job.
create function public.leave_plan(plan uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.plans := private.my_plan(plan, 'worker');
begin
  update public.plans x set worker_id = null, state = case when x.state = 'on' and not x.backup then 'paused' else x.state end,
    paused_for = case when x.state = 'on' and not x.backup then 'declined' else x.paused_for end, state_since = now() where x.id = plan returning * into p;
  perform private.tell_plan(p.customer_id, p, private.first_name(auth.uid()) || ' can''t keep doing this. Visits already booked still stand.');
  perform private.ping(p.customer_id, 'plan', null);
end $$;

-- Takes down visits nobody is booked for yet. Booked ones stay until someone cancels them.
create function private.clear_visits(plan uuid, actor text, me uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  for j in select * from public.jobs x where x.plan_id = plan and x.state in ('held', 'open') order by x.id for update loop
    -- The day is free again, in case the plan goes on.
    delete from public.plan_visits v where v.job_id = j.id;
    perform private.move_job(j.id, case j.state when 'open' then 'withdraw' when 'held' then case actor when 'customer' then 'withdraw_held' else 'reject_hold' end end, actor, me);
  end loop;
end $$;

create function public.pause_plan(plan uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.plans := private.my_plan(plan, 'customer');
begin
  if p.state <> 'on' then perform private.fail('not_possible_now'); end if;
  if not private.within_limit('plan-pause:' || plan, 5, '1 day') then perform private.fail('too_many'); end if;
  update public.plans x set state = 'paused', paused_for = 'customer', state_since = now() where x.id = plan;
  perform private.clear_visits(plan, 'customer', p.customer_id);
  perform private.tell_plan(p.worker_id, p, private.first_name(p.customer_id) || ' paused this. Visits already booked still stand.');
  perform private.ping(p.worker_id, 'plan', null);
end $$;

-- open_up also lets anyone nearby take the visits, for when the person asked said no.
create function public.resume_plan(plan uuid, seen_total int, open_up boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  p public.plans := private.my_plan(plan, 'customer');
begin
  if p.state not in ('paused', 'asked') or (p.state = 'asked' and not open_up) then perform private.fail('not_possible_now'); end if;
  if p.worker_id is null and p.paused_for = 'declined' and not open_up then perform private.fail('not_possible_now'); end if;
  if seen_total is distinct from p.price_cents + private.setting_int('customer_fee_cents') then perform private.fail('price_changed'); end if;
  perform private.check_payer(me, p.worker_id);
  update public.plans x set state = 'on', paused_for = null, fee_cents = private.setting_int('customer_fee_cents'), state_since = now() where x.id = plan returning * into p;
  perform private.tell_plan(p.worker_id, p, private.first_name(me) || ' started this again.');
  perform private.ping(p.worker_id, 'plan', null);
  perform private.run_plan(plan);
end $$;

create function public.end_plan(plan uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.plans := private.my_plan(plan, 'customer');
begin
  if p.state = 'ended' then return; end if;
  update public.plans x set state = 'ended', paused_for = null, asked_id = null, state_since = now() where x.id = plan;
  perform private.clear_visits(plan, 'customer', p.customer_id);
  perform private.tell_plan(p.worker_id, p, private.first_name(p.customer_id) || ' ended this. Visits already booked still stand.');
  perform private.ping(who, 'plan', null) from unnest(array[p.worker_id, p.asked_id]) who;
end $$;

-- A plan stops by itself and says why, instead of failing again and again.
create function private.stop_plan(p public.plans, why text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.plans x set state = 'paused', paused_for = why, state_since = now() where x.id = p.id and x.state = 'on';
  if not found then return; end if;
  if why <> 'account' then
    perform private.tell_plan(p.customer_id, p, 'This is paused. ' || case why
      when 'card' then 'Your card needs attention before we can book more visits.'
      when 'price' then 'Our fee changed, so please check the new total.'
      when 'place' then 'Something about the address needs fixing.'
      when 'terms' then 'Our terms changed. Read and agree to them, then start it again.'
      when 'service' then 'We don''t offer this there anymore.'
      else 'We couldn''t book the next visit. Open it to try again.' end);
  end if;
  perform private.tell_plan(p.worker_id, p, 'This is paused for now. Visits already booked still stand.');
  perform private.ping(p.worker_id, 'plan', null);
  perform private.ping(p.customer_id, 'plan', null);
end $$;

-- For a member who was suspended or is leaving.
create function private.halt_plans(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.plans;
begin
  for p in select * from public.plans x where x.customer_id = member and x.state in ('on', 'asked') for update loop
    update public.plans x set state = 'paused', paused_for = 'account', asked_id = null, state_since = now() where x.id = p.id;
    perform private.tell_plan(p.worker_id, p, 'This is paused for now.');
  end loop;
  for p in select * from public.plans x where member in (x.worker_id, x.asked_id) and x.state <> 'ended' order by x.id for update loop
    perform private.drop_from_plan(p, member, true);
  end loop;
end $$;
-- Takes a regular or an asked person off a plan. It stops only if that leaves nobody and the customer wants no strangers.
create function private.drop_from_plan(p public.plans, member uuid, tell boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare stops boolean := (p.state = 'asked' and p.asked_id = member) or (p.state = 'on' and p.worker_id = member and not p.backup);
begin
  update public.plans x set worker_id = nullif(x.worker_id, member), asked_id = nullif(x.asked_id, member), state_since = now(),
    state = case when stops then 'paused' else x.state end, paused_for = case when stops then 'declined' else x.paused_for end where x.id = p.id;
  if tell then
    perform private.tell_plan(p.customer_id, p, case when p.worker_id = member then 'The person you had for this can''t do it anymore. ' else 'The person you asked can''t take this on. ' end
      || case when stops then 'Ask someone else, or open it to people nearby.' else '' end);
  end if;
  perform private.ping(p.customer_id, 'plan', null);
  perform private.ping(member, 'plan', null);
end $$;
-- For two people who no longer work together. a is the one who decided that.
create function private.part_plans(a uuid, b uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.plans;
begin
  for p in select * from public.plans x where x.state <> 'ended'
    and ((x.customer_id = a and b in (x.worker_id, x.asked_id)) or (x.customer_id = b and a in (x.worker_id, x.asked_id))) order by x.id for update loop
    perform private.drop_from_plan(p, case when p.customer_id = a then b else a end, p.customer_id <> a);
  end loop;
end $$;

-- Making the visits -----------------------------------------------------------------------------

-- The first half hour this person is free for the whole visit. Null when there is none.
create function private.free_start(worker uuid, opens timestamptz, closes timestamptz, minutes int) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select t from generate_series(date_bin('30 minutes', opens + interval '29 minutes 59 seconds', timestamptz '2020-01-01'), closes, interval '30 minutes') t
  where not exists (select 1 from public.jobs j where j.worker_id = worker and j.state in ('booked', 'en_route', 'in_progress') and not j.fixing
    and tstzrange(j.starts_at, j.ends_at) && tstzrange(t, t + make_interval(mins => minutes)))
  order by t limit 1
$$;

-- Books the regular person for one visit, or shows it to people nearby. Returns the job, or null when nobody could be booked.
-- Raises when the plan itself cannot go on.
create function private.make_visit(p public.plans, key text, opens timestamptz, closes timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  job uuid := gen_random_uuid();
  start timestamptz;
  exact boolean := p.kind = 'repeat' and p.from_time = p.to_time;
begin
  perform private.check_member(p.customer_id);
  if p.fee_cents <> private.setting_int('customer_fee_cents') then perform private.fail('price_changed'); end if;
  perform private.check_payer(p.customer_id, p.worker_id);
  -- Someone else gets a little room on an exact time.
  if p.worker_id is null and exact then closes := closes + interval '1 hour'; end if;
  perform private.draft_job(p.customer_id, job, p.service_id, '', p.details, p.answers, p.address_id, p.access_notes, opens,
    case when p.backup and exact then closes + interval '1 hour' else closes end, p.pricing, p.price_cents, p.hours,
    p.first_come or p.worker_id is not null, 'plan:' || p.id || ':' || key, plan => p.id);
  if p.worker_id is not null then
    -- One storm calls for many visits by the same person at once. They are fitted in one after another.
    perform pg_advisory_xact_lock(hashtextextended('worker:' || p.worker_id, 0));
    start := case when exact then opens else private.free_start(p.worker_id, greatest(opens, now()), closes, p.minutes) end;
    begin
      if start is null then perform private.fail('worker_busy'); end if;
      if not private.could_do(p.worker_id, p) then perform private.fail('worker_not_cleared'); end if;
      perform private.book(job, 'book_direct', 'system', p.worker_id, p.price_cents, p.hours, start, p.minutes);
      return job;
    exception when raise_exception then
      if not p.backup then
        delete from public.jobs where id = job;
        return null;
      end if;
    end;
  end if;
  perform private.publish_job(job, 'system', null);
  return job;
end $$;

-- Why a visit could not be made, as a reason to stop the plan.
create function private.stops_for(problem text) returns text
language sql immutable set search_path = '' as $$
  select case when problem in ('card_required', 'unpaid', 'too_many_declines', 'shared_card') then 'card' when problem = 'price_changed' then 'price'
    when problem in ('address_required', 'zip_not_in_state') then 'place'
    when problem in ('not_offered_here', 'pricing_not_allowed', 'bad_answer') then 'service'
    when problem in ('terms_required', 'adult_required', 'name_required', 'phone_required') then 'terms' when problem = 'account_closed' then 'account' else 'other' end
$$;

-- The days a repeating plan falls on.
create function private.plan_days(p public.plans, from_day date, to_day date) returns setof date
language sql stable set search_path = '' as $$
  select d::date from generate_series(greatest(from_day, p.first_day), least(to_day, coalesce(p.last_day, to_day)), interval '1 day') d
  where extract(dow from d)::smallint = any (p.weekdays)
    -- Weeks count from the Sunday of the first one.
    and ((d::date - (p.first_day - extract(dow from p.first_day)::int)) / 7) % p.every_weeks = 0
$$;

create function private.run_plan(plan uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.plans;
  day date;
  opens timestamptz;
  closes timestamptz;
  visit bigint;
  job uuid;
begin
  update public.plans x set ran_at = case when x.kind = 'repeat' then now() else x.ran_at end where x.id = plan and x.state = 'on' returning * into p;
  if p.id is null then return; end if;
  if p.kind = 'weather' then
    insert into private.weather_places (zip) values (p.zip) on conflict do nothing;
    perform private.wake('weather');
    return;
  end if;
  if p.last_day < (now() at time zone p.time_zone)::date then
    update public.plans x set state = 'ended', state_since = now() where x.id = plan;
    return;
  end if;
  for day in select private.plan_days(p, (now() at time zone p.time_zone)::date, (now() at time zone p.time_zone)::date + private.setting_int('plan_ahead_days')) loop
    opens := (day + p.from_time) at time zone p.time_zone;
    closes := (day + p.to_time) at time zone p.time_zone;
    continue when closes < now() + interval '30 minutes';
    insert into public.plan_visits (plan_id, day, state) values (plan, day, 'made') on conflict on constraint plan_visits_plan_id_day_key do nothing returning id into visit;
    continue when visit is null;
    begin
      job := private.make_visit(p, day::text, opens, closes);
    exception when raise_exception or insufficient_privilege then
      delete from public.plan_visits v where v.id = visit;
      perform private.stop_plan(p, private.stops_for(sqlerrm));
      return;
    end;
    update public.plan_visits v set job_id = job, state = case when job is null then 'missed' else 'made' end where v.id = visit;
    if job is null then
      perform private.tell_plan(p.customer_id, p, private.first_name(p.worker_id) || ' can''t make ' || to_char(day, 'Dy, Mon FMDD') || '. Post that visit to find someone else.');
    end if;
  end loop;
end $$;

-- A batch at a time, so no lock is held for long. Each plan is looked at every half hour.
create function private.run_plans(every interval default '30 minutes') returns void
language plpgsql security definer set search_path = '' as $$
declare
  one uuid;
  began timestamptz := clock_timestamp();
begin
  for one in select p.id from public.plans p where p.state = 'on' and p.kind = 'repeat' and (p.ran_at is null or p.ran_at <= now() - every)
    order by p.ran_at nulls first limit 200 for update skip locked loop
    begin
      perform private.run_plan(one);
    exception when others then
      update public.plans p set ran_at = now() where p.id = one;
      raise warning 'plan % did not run: %', one, sqlerrm;
    end;
    -- The rest is for the next minute.
    exit when clock_timestamp() > began + interval '20 seconds';
  end loop;
end $$;
select cron.schedule('run-plans', '* * * * *', 'select private.run_plans()');

-- Leaves out a day that is not booked yet. A booked one is cancelled like any job.
create function public.skip_visit(plan uuid, day date) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.plans := private.my_plan(plan, 'customer');
begin
  if p.kind <> 'repeat' or p.state = 'ended' or not exists (select 1 from private.plan_days(p, current_date - 1, current_date + 400) d where d = skip_visit.day) then
    perform private.fail('not_possible_now');
  end if;
  insert into public.plan_visits (plan_id, day, state) values (plan, skip_visit.day, 'skipped') on conflict on constraint plan_visits_plan_id_day_key do nothing;
  if not found then perform private.fail('not_possible_now'); end if;
end $$;
create function public.unskip_visit(plan uuid, day date) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.plans := private.my_plan(plan, 'customer');
begin
  delete from public.plan_visits v where v.plan_id = plan and v.day = unskip_visit.day and v.state = 'skipped';
  perform private.run_plan(plan);
end $$;

-- The next days of a repeating plan, for either side.
create function public.next_visits(plan uuid) returns table (day date, starts timestamptz, state text, job_id uuid)
language sql stable security definer set search_path = '' as $$
  select d, (d + p.from_time) at time zone p.time_zone, coalesce(v.state, 'coming'),
    case when p.customer_id = auth.uid() or exists (select 1 from public.jobs j where j.id = v.job_id and j.worker_id = auth.uid()) then v.job_id end
  from public.plans p, lateral private.plan_days(p, (now() at time zone p.time_zone)::date, greatest((now() at time zone p.time_zone)::date, p.first_day) + 120) d
  left join public.plan_visits v on v.plan_id = next_visits.plan and v.day = d
  where p.id = next_visits.plan and p.kind = 'repeat' and p.state <> 'ended' and auth.uid() in (p.customer_id, p.worker_id, p.asked_id)
  order by d limit 6
$$;

-- What a worker agreed to do every time, or is asked to. The town and how far, not the address.
create function public.work_plans() returns table (id uuid, state text, mine boolean, title text, service_id text, details text, answers jsonb, pricing text, price_cents int,
  hours numeric, minutes int, kind text, every_weeks int, weekdays smallint[], first_day date, last_day date, from_time time, to_time time, weather text, amount numeric,
  monthly_limit int, finish_hours int, time_zone text, city text, miles int, customer_id uuid, customer_name text, customer_stars numeric, customer_reviews int)
language sql stable security definer set search_path = '' as $$
  select p.id, p.state, p.worker_id is not distinct from auth.uid(), p.title, p.service_id, p.details, p.answers, p.pricing, p.price_cents, p.hours, p.minutes, p.kind, p.every_weeks::int, p.weekdays,
    p.first_day, p.last_day, p.from_time, p.to_time, p.weather, p.amount, p.monthly_limit::int, p.finish_hours::int, p.time_zone, a.city,
    private.miles(w.location, private.blurred(z.point, p.customer_id || p.zip)), p.customer_id, private.first_name(p.customer_id), r.stars, r.reviews
  from public.plans p
  join public.addresses a on a.id = p.address_id
  join public.worker_profiles w on w.user_id = auth.uid()
  cross join lateral private.zip_place(p.zip) z
  cross join lateral private.rating(p.customer_id, false) r
  where auth.uid() in (p.worker_id, p.asked_id) and p.state <> 'ended'
  order by p.worker_id is not null, p.created_at desc
$$;

-- Weather ---------------------------------------------------------------------------------------

-- One row for each ZIP code with a weather plan. We ask about the middle of the ZIP code, never about an address.
create table private.weather_places (
  zip public.us_zip primary key,
  -- The forecast square the National Weather Service gave us for it. It can change, so it is looked up again now and then.
  grid text,
  grid_at timestamptz,
  next_at timestamptz not null default now(),
  tries int not null default 0,
  checked_at timestamptz,
  -- When the forecast itself was made.
  issued_at timestamptz,
  problem text
);
alter table private.weather_places enable row level security;
-- What each hour brings. A past hour keeps the last thing said about it, which is our estimate of what fell.
create table private.weather_hours (
  zip public.us_zip not null references private.weather_places on delete cascade,
  weather text not null check (weather in ('snow', 'rain', 'wind', 'freeze')),
  hour timestamptz not null,
  -- Inches in that hour, or miles an hour, or degrees Fahrenheit.
  value numeric not null,
  primary key (zip, weather, hour)
);
alter table private.weather_hours enable row level security;

-- True while a plan there may start a visit, or a visit it made may still change.
create function private.weather_wanted(in_zip text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select exists (select 1 from public.plans p where p.zip = in_zip and p.kind = 'weather' and (p.state = 'on' or exists (
    select 1 from public.plan_visits v join public.jobs j on j.id = v.job_id where v.plan_id = p.id and v.state = 'made' and j.state in ('held', 'open', 'booked')))));
end $$;

create function public.claim_weather(sender_key text) returns table (zip text, lat double precision, lon double precision, grid text)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_caller(sender_key);
  return query
  with due as (
    update private.weather_places w set tries = w.tries + 1, next_at = now() + interval '5 minutes' * least((w.tries + 1) ^ 2, 12),
      grid = case when w.grid_at > now() - interval '7 days' then w.grid end
    where w.zip in (select x.zip from private.weather_places x where x.next_at <= now()
      and private.weather_wanted(x.zip) order by x.next_at limit 40 for update skip locked)
    returning w.zip, w.grid)
  select due.zip::text, round(extensions.st_y(z.point::extensions.geometry)::numeric, 4)::double precision, round(extensions.st_x(z.point::extensions.geometry)::numeric, 4)::double precision, due.grid
  from due, lateral private.zip_place(due.zip) z;
end $$;

-- hours: [{"weather", "hour", "value"}]
create function public.note_weather(zip text, grid text, issued timestamptz, hours jsonb, problem text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if problem is not null then
    update private.weather_places w set problem = left(note_weather.problem, 200) where w.zip = note_weather.zip;
    return;
  end if;
  update private.weather_places w set grid = note_weather.grid, grid_at = case when w.grid is distinct from note_weather.grid then now() else coalesce(w.grid_at, now()) end,
    checked_at = clock_timestamp(), issued_at = issued, tries = 0, next_at = now() + interval '55 minutes', problem = null where w.zip = note_weather.zip;
  -- What was said about hours to come is replaced whole: rain that became snow is not rain anymore.
  delete from private.weather_hours h where h.zip = note_weather.zip and h.hour >= date_trunc('hour', now());
  insert into private.weather_hours (zip, weather, hour, value)
  select note_weather.zip, h ->> 'weather', (h ->> 'hour')::timestamptz, (h ->> 'value')::numeric from jsonb_array_elements(hours) h
  on conflict on constraint weather_hours_pkey do update set value = excluded.value;
end $$;

-- Looks at a few plans whose forecast is newer than their last look. Returns how many, so the caller knows when to stop.
create function public.watch_storms(sender_key text) returns int
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_caller(sender_key);
  return private.watch_storms(20);
end $$;
create function private.watch_storms(most int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  one uuid;
  n int := 0;
begin
  for one in select p.id from public.plans p join private.weather_places w on w.zip = p.zip
    where p.kind = 'weather' and w.checked_at > coalesce(p.ran_at, '-infinity') and private.weather_wanted(p.zip)
    order by p.ran_at nulls first limit most for update of p skip locked loop
    n := n + 1;
    begin
      perform private.watch_storm(one);
    exception when others then
      raise warning 'weather plan % did not run: %', one, sqlerrm;
    end;
    update public.plans p set ran_at = clock_timestamp() where p.id = one;
  end loop;
  return n;
end $$;

-- Groups the hours that count into stretches. Snow and rain add up. Wind and cold are the worst hour.
create function private.storms(in_zip text, of_weather text, want numeric) returns table (storm tstzrange, total numeric)
language sql stable security definer set search_path = '' as $$
  with hours as (
    select h.hour, h.value, lag(h.hour) over (order by h.hour) as before from private.weather_hours h
    where h.zip = in_zip and h.weather = of_weather and h.hour between now() - interval '3 days' and now() + interval '3 days'
      and case of_weather when 'wind' then h.value >= want * 0.8 when 'freeze' then h.value <= want + 4 else h.value > 0.005 end
  ), marked as (
    select hour, value, count(*) filter (where before is null or hour - before > make_interval(hours => case when of_weather in ('wind', 'freeze') then 14 else private.setting_int('storm_gap_hours') end))
      over (order by hour) as n from hours
  )
  select tstzrange(min(hour), max(hour) + interval '1 hour'), round(case of_weather when 'wind' then max(value) when 'freeze' then min(value) else sum(value) end, 1) from marked group by n order by 1
$$;

create function private.storm_words(of_weather text, amount numeric) returns text
language sql immutable set search_path = '' as $$
  select 'About ' || trim(trailing '.' from trim(trailing '0' from amount::text || case when amount::text like '%.%' then '' else '.' end)) || case of_weather when 'snow' then ' inches of snow' when 'rain' then ' inches of rain'
    when 'wind' then ' mph wind' else '°F' end
$$;

-- Someone already on the way still does the job.
create function private.call_off(visit bigint, total numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  select x.* into j from public.jobs x join public.plan_visits v on v.job_id = x.id where v.id = visit for update of x;
  if j.id is null or j.state not in ('held', 'open', 'booked') then return; end if;
  perform private.move_job(j.id, case j.state when 'open' then 'withdraw' when 'held' then 'reject_hold' else 'cancel_booked' end, 'system', null, 'weather');
  update public.plan_visits v set state = 'called_off', estimate = total where v.id = visit;
end $$;

-- Starts, moves, or calls off a visit as the forecast changes.
create function private.watch_storm(plan uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.plans;
  s record;
  v public.plan_visits;
  j public.jobs;
  gap interval;
  opens timestamptz;
  closes timestamptz;
  start timestamptz;
  job uuid;
  cold boolean;
  enough boolean;
  other record;
begin
  select * into p from public.plans x where x.id = plan for update;
  if p.id is null or p.kind <> 'weather' then return; end if;
  -- An old forecast starts nothing and calls nothing off.
  if not exists (select 1 from private.weather_places w where w.zip = p.zip and w.issued_at > now() - make_interval(hours => private.setting_int('weather_stale_hours'))) then return; end if;
  cold := p.weather = 'freeze';
  gap := make_interval(hours => private.setting_int('storm_gap_hours'));

  -- Visits already made follow the storm, also when the plan has since been paused or ended.
  for v in select * from public.plan_visits x where x.plan_id = plan and x.state = 'made' and upper(x.storm) > now() - interval '1 day' order by lower(x.storm) for update loop
    -- Called off a moment ago, when two storms became one.
    continue when not exists (select 1 from public.plan_visits x where x.id = v.id and x.state = 'made');
    select x.* into s from private.storms(p.zip, p.weather, p.amount) x where x.storm && tstzrange(lower(v.storm) - gap, upper(v.storm) + gap)
      order by case when cold then x.total else -x.total end limit 1;
    enough := s.total is not null and case when cold then s.total <= p.amount + 2 else s.total * 100 >= p.amount * private.setting_int('storm_off_percent') end;
    select * into j from public.jobs x where x.id = v.job_id for update;
    if not enough then
      perform private.call_off(v.id, coalesce(s.total, 0));
      continue;
    end if;
    -- Two storms have become one, and one storm is one visit. The one that has begun stays, or else the first.
    for other in select x.id, y.state as job_state from public.plan_visits x left join public.jobs y on y.id = x.job_id
      where x.plan_id = plan and x.id <> v.id and x.state = 'made' and x.storm && range_merge(v.storm, s.storm) loop
      if other.job_state in ('held', 'open', 'booked') then perform private.call_off(other.id, s.total);
      elsif j.state in ('held', 'open', 'booked') then perform private.call_off(v.id, s.total); end if;
    end loop;
    continue when not exists (select 1 from public.plan_visits x where x.id = v.id and x.state = 'made');
    begin
      update public.plan_visits x set storm = range_merge(x.storm, s.storm), estimate = s.total where x.id = v.id;
    exception when exclusion_violation then
      null; -- It reached one that was skipped or done.
    end;
    -- It goes on longer than expected, so the work starts later.
    if not cold and j.state in ('open', 'booked') and upper(s.storm) >= coalesce(j.starts_at, j.earliest) + interval '1 hour' then
      opens := upper(s.storm);
      closes := opens + make_interval(hours => p.finish_hours);
      if j.state = 'booked' then
        update public.jobs x set fixing = true where x.id = j.id;
        start := private.free_start(j.worker_id, opens, closes, p.minutes);
        update public.jobs x set fixing = false where x.id = j.id;
        continue when start is null;
        update public.jobs x set earliest = opens, latest = closes, starts_at = start, ends_at = start + make_interval(mins => p.minutes) where x.id = j.id returning * into j;
        update public.job_parts x set starts_at = start where x.job_id = j.id and x.kind = 'whole' and x.state = 'planned';
        perform private.notify(who, 'jobs', j.title, 'The storm is lasting longer. The new time is ' || private.when_words(start, j.time_zone) || '.', '/job/' || j.id, 'job:' || j.id, true, true)
          from unnest(array[j.customer_id, j.worker_id]) who;
      else
        update public.jobs x set earliest = opens, latest = closes where x.id = j.id returning * into j;
      end if;
      perform private.ping(who, 'job', j.id) from unnest(array[j.customer_id, j.worker_id]) who;
    end if;
  end loop;

  if p.state <> 'on' then return; end if;
  for s in select * from private.storms(p.zip, p.weather, p.amount) loop
    continue when case when cold then s.total > p.amount else s.total < p.amount end;
    if cold then
      -- Covering plants helps only before it gets cold.
      continue when lower(s.storm) not between now() + interval '3 hours' and now() + interval '36 hours';
      opens := greatest(now(), lower(s.storm) - make_interval(hours => p.finish_hours));
      closes := lower(s.storm) - interval '1 hour';
    else
      opens := greatest(upper(s.storm), now());
      closes := upper(s.storm) + make_interval(hours => p.finish_hours);
      continue when upper(s.storm) > now() + make_interval(hours => private.setting_int('storm_lead_hours')) or closes < now() + interval '1 hour';
    end if;
    -- Weather that was already over when the plan began is not what they asked for.
    continue when upper(s.storm) <= p.created_at;
    continue when exists (select 1 from public.plan_visits x where x.plan_id = plan and x.state <> 'called_off' and x.storm && tstzrange(lower(s.storm) - gap, upper(s.storm) + gap));
    if (select count(*) from public.plan_visits x where x.plan_id = plan and x.state = 'made'
      and date_trunc('month', lower(x.storm) at time zone p.time_zone) = date_trunc('month', lower(s.storm) at time zone p.time_zone)) >= p.monthly_limit then
      insert into public.plan_visits (plan_id, storm, estimate, state) values (plan, s.storm, s.total, 'over_limit');
      perform private.tell_plan(p.customer_id, p, private.storm_words(p.weather, s.total) || ' is coming, but you''ve reached your limit for the month. Post a job if you want this one done.', true);
      continue;
    end if;
    begin
      job := private.make_visit(p, lower(s.storm)::text, opens, closes);
    exception when raise_exception or insufficient_privilege then
      perform private.stop_plan(p, private.stops_for(sqlerrm));
      return;
    end;
    insert into public.plan_visits (plan_id, storm, estimate, job_id, state) values (plan, s.storm, s.total, job, case when job is null then 'missed' else 'made' end);
    perform private.tell_plan(p.customer_id, p, private.storm_words(p.weather, s.total) || case when cold then ' is coming. ' else '. ' end || case
      when job is null then private.first_name(p.worker_id) || ' can''t make it. Post it to find someone else.'
      when exists (select 1 from public.jobs x where x.id = job and x.state = 'booked') then private.first_name(p.worker_id) || ' is booked for '
        || (select private.when_words(x.starts_at, x.time_zone) from public.jobs x where x.id = job) || '. Don''t need it? You have '
        || private.setting_int('visit_skip_hours') || ' hours to cancel free.'
      else 'We''re finding someone. Don''t need it? Take it down.' end, true);
  end loop;
end $$;

select cron.schedule('watch-weather', '*/10 * * * *', $$
  select private.wake('weather') where exists (select 1 from private.weather_places w where w.next_at <= now() and private.weather_wanted(w.zip))
    or exists (select 1 from public.plans p join private.weather_places w on w.zip = p.zip where p.kind = 'weather' and p.state = 'on' and w.checked_at > coalesce(p.ran_at, '-infinity'))
$$);
create function private.sweep_weather() returns void
language sql security definer set search_path = '' as $$
  delete from private.weather_hours where hour < now() - interval '7 days';
  delete from private.weather_places w where not exists (select 1 from public.plans p where p.zip = w.zip and p.kind = 'weather' and p.state <> 'ended') and not private.weather_wanted(w.zip);
  insert into private.concerns (kind, detail)
  select 'weather_down', 'No fresh forecast for ' || count(*) || ' ZIP codes. Weather plans there are not starting visits.' from private.weather_places w
  where coalesce(w.checked_at, w.next_at) < now() - interval '6 hours' and exists (select 1 from public.plans p where p.zip = w.zip and p.kind = 'weather' and p.state = 'on')
    and not exists (select 1 from private.concerns c where c.kind = 'weather_down' and c.closed_at is null) having count(*) > 0;
$$;
select cron.schedule('sweep-weather', '53 * * * *', 'select private.sweep_weather()');

-- The names of people on a plan can be read too, before there is a job between them.
create or replace function public.names(members uuid[]) returns table (user_id uuid, name text, stars numeric, reviews int)
language sql stable security definer set search_path = '' as $$
  select p.user_id, case when exists (select 1 from public.threads t where t.customer_id = auth.uid() and t.worker_id = p.user_id)
      or exists (select 1 from public.jobs j where j.worker_id = auth.uid() and j.customer_id = p.user_id)
    then p.display_name else split_part(trim(p.display_name), ' ', 1) end, r.stars, r.reviews
  from public.profiles p
  cross join lateral private.rating(p.user_id, exists (select 1 from public.threads t where t.worker_id = p.user_id and t.customer_id = auth.uid())) r
  where p.user_id = any (members[1:100]) and (exists (select 1 from public.threads t
    where (t.customer_id = auth.uid() and t.worker_id = p.user_id) or (t.worker_id = auth.uid() and t.customer_id = p.user_id))
    or exists (select 1 from public.plans l where l.customer_id = auth.uid() and p.user_id in (l.worker_id, l.asked_id)))
$$;

grant execute on function public.make_plan, public.answer_plan, public.ask_for_plan, public.leave_plan, public.pause_plan, public.resume_plan, public.end_plan,
  public.skip_visit, public.unskip_visit, public.next_visits, public.work_plans to authenticated;
grant execute on function public.claim_weather, public.note_weather, public.watch_storms to service_role;
