-- People worth keeping, things worth not typing twice, inviting neighbors, and watching someone arrive.

-- People a member saved ---------------------------------------------------------------------------

create table public.favorites (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  worker_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now(),
  primary key (user_id, worker_id),
  check (user_id <> worker_id)
);
create index on public.favorites (worker_id);
alter table public.favorites enable row level security;
create policy "members read who they saved" on public.favorites for select to authenticated using (user_id = (select auth.uid()));
create policy "members save workers they can see" on public.favorites for insert to authenticated with check (user_id = (select auth.uid())
  and exists (select 1 from public.worker_profiles w where w.user_id = worker_id and w.status = 'active'));
create policy "members forget workers" on public.favorites for delete to authenticated using (user_id = (select auth.uid()));
grant select, delete, insert (worker_id) on public.favorites to authenticated;

-- People the member saved, then people who finished work for them, with what they did last.
create function public.my_people() returns table (worker_id uuid, name text, stars numeric, reviews int, saved boolean, taking_work boolean, last_service text, last_title text, last_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with known as (
    select f.worker_id, true as saved from public.favorites f where f.user_id = auth.uid()
    union
    select distinct j.worker_id, exists (select 1 from public.favorites f where f.user_id = auth.uid() and f.worker_id = j.worker_id)
    from public.jobs j where j.customer_id = auth.uid() and j.state = 'completed'
  )
  select k.worker_id, p.display_name, r.stars, r.reviews, k.saved, w.accepting, l.service_id, l.title, l.completed_at
  from known k
  join public.worker_profiles w on w.user_id = k.worker_id and w.status = 'active'
  join public.profiles p on p.user_id = k.worker_id
  cross join lateral private.rating(k.worker_id, true) r
  left join lateral (select j.service_id, j.title, j.completed_at from public.jobs j
    where j.customer_id = auth.uid() and j.worker_id = k.worker_id and j.state = 'completed' order by j.completed_at desc limit 1) l on true
  where not private.blocked(auth.uid(), k.worker_id)
  order by k.saved desc, l.completed_at desc nulls last, p.display_name limit 30
$$;

-- Homes, vehicles, and pets -----------------------------------------------------------------------

-- Answers to questions many jobs ask, kept by the names in packages/shared/src/facts.ts.
alter table public.addresses add column facts jsonb not null default '{}' check (jsonb_typeof(facts) = 'object' and length(facts::text) <= 2000);
grant insert (facts), update (facts) on public.addresses to authenticated;

create table public.saved_things (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('vehicle', 'pet')),
  name text not null check (length(trim(name)) between 1 and 40),
  facts jsonb not null default '{}' check (jsonb_typeof(facts) = 'object' and length(facts::text) <= 2000),
  added_at timestamptz not null default now()
);
create index on public.saved_things (user_id);
alter table public.saved_things enable row level security;
create policy "members read their things" on public.saved_things for select to authenticated using (user_id = (select auth.uid()));
create policy "members add their things" on public.saved_things for insert to authenticated with check (user_id = (select auth.uid()));
create policy "members change their things" on public.saved_things for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "members delete their things" on public.saved_things for delete to authenticated using (user_id = (select auth.uid()));
grant select, delete, insert (kind, name, facts), update (name, facts) on public.saved_things to authenticated;

create function private.limit_things() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.saved_things t where t.user_id = new.user_id) >= 30 then perform private.fail('too_many'); end if;
  return new;
end $$;
create trigger limit_things before insert on public.saved_things for each row execute function private.limit_things();

-- Inviting neighbors ------------------------------------------------------------------------------

insert into public.settings (key, value, about) values
  ('referral_most', '20', 'Rewards one member can earn in a year by inviting people.');
insert into public.settings (key, value, about, shown) values
  ('referral_join_days', '14', 'Days after joining in which someone can still say who invited them.', false);

create table private.invite_codes (
  user_id uuid primary key references auth.users on delete cascade,
  code text not null unique
);
alter table private.invite_codes enable row level security;
create table private.referrals (
  friend_id uuid primary key references auth.users on delete cascade,
  by_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now(),
  -- What the screen promised when they joined. A later change of the setting does not take it back.
  promised_cents int not null check (promised_cents >= 0),
  state text not null default 'joined' check (state in ('joined', 'earned', 'refused')),
  check (friend_id <> by_id)
);
create index on private.referrals (by_id);
alter table private.referrals enable row level security;
create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references auth.users on delete restrict,
  friend_id uuid not null references auth.users on delete restrict,
  cents int not null check (cents > 0),
  earned_at timestamptz not null default now(),
  -- Set once it went back to the card a job was paid with.
  sent_at timestamptz,
  refund_id uuid references public.refunds on delete restrict,
  unique (member_id, friend_id)
);
create index on public.rewards (refund_id);
create index on public.rewards (friend_id);
create index on public.rewards (earned_at) where sent_at is null;
alter table public.rewards enable row level security;
create policy "members read their rewards" on public.rewards for select to authenticated using (member_id = (select auth.uid()));
grant select (id, member_id, cents, earned_at, sent_at) on public.rewards to authenticated;

-- The member's own code, made the first time they ask.
create function public.my_invite() returns table (code text, joined int, by_name text, can_use boolean)
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  made text;
begin
  if me is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  while not exists (select 1 from private.invite_codes c where c.user_id = me) loop
    -- No letters or digits that look alike.
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(b.bytes, i) % 31, 1), '') into made
    from (select extensions.gen_random_bytes(8) as bytes) b, generate_series(0, 7) i;
    insert into private.invite_codes values (me, made) on conflict do nothing;
  end loop;
  return query select c.code, (select count(*)::int from private.referrals r where r.by_id = me),
    (select private.first_name(r.by_id) from private.referrals r where r.friend_id = me),
    not exists (select 1 from private.referrals r where r.friend_id = me)
      and exists (select 1 from public.accounts a where a.user_id = me and a.created_at > now() - make_interval(days => private.setting_int('referral_join_days')))
      and not exists (select 1 from public.jobs j where j.customer_id = me and j.state = 'completed')
  from private.invite_codes c where c.user_id = me;
end $$;

create function public.use_invite(code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  host uuid;
begin
  if me is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  if not private.within_limit('invite:' || me, 10, '1 day') then perform private.fail('too_many'); end if;
  select c.user_id into host from private.invite_codes c join public.accounts a on a.user_id = c.user_id and a.status = 'active'
  where c.code = upper(regexp_replace(use_invite.code, '[^A-Za-z0-9]', '', 'g'));
  if host is null or host = me then perform private.fail('bad_code'); end if;
  if not (select m.can_use from public.my_invite() m) then perform private.fail('code_too_late'); end if;
  -- Two people cannot invite each other.
  if exists (select 1 from private.referrals r where r.friend_id = host and r.by_id = me) then perform private.fail('bad_code'); end if;
  insert into private.referrals (friend_id, by_id, promised_cents) values (me, host, private.setting_int('referral_reward_cents'));
  perform private.notify(host, 'jobs', private.first_name(me) || ' joined', 'They used your invite.', '/invite', about => me);
  return private.first_name(host);
end $$;

-- A finished, paid job that nobody can dispute anymore.
create function private.settled_payment(member uuid, at_least int) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.payments p join public.jobs j on j.id = p.job_id
  where p.customer_id = member and p.kind = 'work' and p.state = 'captured' and p.bank_dispute is null and p.refunded_cents = 0
    and p.paid_at > now() - interval '120 days' and p.cents - p.rewarded_cents >= at_least
    and j.state = 'completed' and j.completed_at < now() - make_interval(hours => private.setting_int('dispute_window_hours'))
    and not exists (select 1 from public.job_events e where e.job_id = j.id and e.action like 'dispute%')
  order by p.paid_at desc limit 1
$$;

-- Scrambled marks of cards that already earned a reward, so leaving and joining again earns nothing. Swept like the marks of people we suspended.
create table private.rewarded_cards (
  key text primary key,
  at timestamptz not null default now()
);
alter table private.rewarded_cards enable row level security;

create function private.settle_referrals() returns void
language plpgsql security definer set search_path = '' as $$
declare
  r private.referrals;
  w public.rewards;
  payment uuid;
  p public.payments;
  back uuid;
begin
  for r in select * from private.referrals x where x.state = 'joined' and private.settled_payment(x.friend_id, 0) is not null limit 200 for update skip locked loop
    -- One reward for each real person: a card seen on any other account earns nothing.
    begin
    if exists (select 1 from public.cards a join public.cards b on b.fingerprint = a.fingerprint and b.user_id <> a.user_id where a.user_id = r.friend_id)
      or exists (select 1 from public.cards a join private.rewarded_cards c on c.key = private.scrambled(a.fingerprint) where a.user_id = r.friend_id)
      or exists (select 1 from public.jobs j where j.state = 'completed' and j.customer_id = r.friend_id and j.worker_id = r.by_id
        and not exists (select 1 from public.jobs o where o.customer_id = r.friend_id and o.state = 'completed' and o.worker_id <> r.by_id)) then
      update private.referrals x set state = 'refused' where x.friend_id = r.friend_id;
      continue;
    end if;
    update private.referrals x set state = 'earned' where x.friend_id = r.friend_id;
    insert into private.rewarded_cards (key) select private.scrambled(c.fingerprint) from public.cards c where c.user_id = r.friend_id on conflict do nothing;
    continue when r.promised_cents = 0;
    insert into public.rewards (member_id, friend_id, cents) values (r.friend_id, r.friend_id, r.promised_cents);
    if (select count(*) from public.rewards x where x.member_id = r.by_id and x.friend_id <> x.member_id and x.earned_at > now() - interval '1 year') < private.setting_int('referral_most') then
      insert into public.rewards (member_id, friend_id, cents) values (r.by_id, r.friend_id, r.promised_cents);
      perform private.notify(r.by_id, 'jobs', 'You earned ' || private.dollars(r.promised_cents), 'Someone you invited finished their first job. It goes back to your card after your next paid job.', '/invite');
    end if;
    exception when others then
      raise warning 'referral of % was not settled: %', r.friend_id, sqlerrm;
    end;
  end loop;
  -- A reward goes back to the card a job was paid with. Our share pays for it, and the worker's never changes.
  for w in select * from public.rewards x where x.sent_at is null and exists (select 1 from public.accounts a where a.user_id = x.member_id and a.status = 'active')
    and private.settled_payment(x.member_id, x.cents) is not null order by x.earned_at limit 200 for update skip locked loop
    begin
    payment := private.settled_payment(w.member_id, w.cents);
    continue when payment is null;
    select * into p from public.payments x where x.id = payment for update;
    update public.payments x set rewarded_cents = x.rewarded_cents + w.cents where x.id = payment;
    insert into public.refunds (payment_id, customer_id, cents, reward) values (payment, w.member_id, w.cents, true) returning id into back;
    perform private.post('reward', 'reward:' || w.id, payment, null, null, jsonb_build_object('rewards', w.cents, 'held', -w.cents));
    insert into private.money_ops (kind, refund_id, cents, ref) values ('refund', back, w.cents, p.charge_ref);
    update public.rewards x set sent_at = now(), refund_id = back where x.id = w.id;
    perform private.notify(w.member_id, 'jobs', private.dollars(w.cents) || ' is on its way back', 'Your invite reward is going to the card you paid with.', '/invite');
    exception when others then
      raise warning 'reward % was not sent: %', w.id, sqlerrm;
    end;
  end loop;
  delete from private.rewarded_cards where at < now() - make_interval(days => private.setting_int('ban_memory_days'));
end $$;
select cron.schedule('settle-referrals', '29 * * * *', 'select private.settle_referrals()');

-- Watching someone arrive -------------------------------------------------------------------------

-- Where a worker is while they are on the way. One row, replaced each time, and gone when they start or the job ends.
create table private.spots (
  job_id uuid primary key references public.jobs on delete cascade,
  worker_id uuid not null references auth.users on delete cascade,
  point extensions.geography(point, 4326) not null,
  -- Where they set out from is often their home. The customer sees a pin only once they are well away from it.
  set_out extensions.geography(point, 4326) not null,
  away boolean not null default false,
  at timestamptz not null default now()
);
create index on private.spots (worker_id);
create index on private.spots (at);
alter table private.spots enable row level security;
-- The front door as a point, looked up when a worker sets out.
alter table public.job_addresses add column door extensions.geography(point, 4326), add column door_tries int not null default 0;

create function private.find_door(job uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.job_addresses a where a.job_id = job and a.door is null and a.door_tries < 3) then perform private.wake('place'); end if;
end $$;
create function public.claim_doors(sender_key text) returns table (job uuid, line1 text, city text, state text, zip text)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_caller(sender_key);
  return query update public.job_addresses a set door_tries = a.door_tries + 1 from public.jobs j
    where j.id = a.job_id and j.state = 'en_route' and a.door is null and a.door_tries < 3
    returning a.job_id, a.line1, j.city, j.in_state::text, j.zip::text;
end $$;
create function public.note_door(job uuid, lat double precision, lon double precision) returns void
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  found_at extensions.geography := extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)::extensions.geography;
begin
  select * into j from public.jobs x where x.id = job;
  -- A street of the same name in another town is worse than no pin.
  if j.id is null or extensions.st_distance(j.point, found_at) > 60 * 1609.344 then return; end if;
  update public.job_addresses a set door = found_at where a.job_id = job;
  perform private.ping(j.customer_id, 'spot', job);
end $$;

-- The worker's phone calls this while they drive. False means stop: they arrived, or the job is off.
create function public.share_spot(job uuid, lat double precision, lon double precision) returns boolean
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  select * into j from public.jobs x where x.id = job and x.worker_id = auth.uid();
  if j.id is null or j.state <> 'en_route' then return false; end if;
  if lat not between 15 and 72 or lon not between -180 and -60 then perform private.fail('bad_place'); end if;
  if not private.within_limit('spot:' || auth.uid(), 900, '1 hour') then return true; end if;
  insert into private.spots as s (job_id, worker_id, point, set_out)
  select job, j.worker_id, here, here from (select extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)::extensions.geography as here) x
  on conflict (job_id) do update set point = excluded.point, at = now(), away = s.away or extensions.st_distance(s.set_out, excluded.point) > 1200;
  perform private.ping(j.customer_id, 'spot', job);
  return true;
end $$;
create function public.stop_spot(job uuid) returns void
language sql security definer set search_path = '' as $$
  delete from private.spots s where s.job_id = job and s.worker_id = auth.uid()
$$;

-- For the customer, while someone is on the way. The minutes are our own rough guess from the distance.
create function public.where_is(job uuid) returns table (lat double precision, lon double precision, at timestamptz, door_lat double precision, door_lon double precision,
  miles numeric, minutes int)
language sql stable security definer set search_path = '' as $$
  select case when s.away then extensions.st_y(s.point::extensions.geometry) end, case when s.away then extensions.st_x(s.point::extensions.geometry) end, s.at,
    extensions.st_y(a.door::extensions.geometry), extensions.st_x(a.door::extensions.geometry), round(d.miles, 1),
    -- Roads are longer than a straight line, and short trips are slower.
    case when d.miles is not null then greatest(1, ceil(d.miles * 1.3 / case when d.miles < 3 then 20 when d.miles < 15 then 30 else 50 end * 60))::int end
  from public.jobs j
  join private.spots s on s.job_id = j.id
  join public.job_addresses a on a.job_id = j.id
  cross join lateral (select (extensions.st_distance(s.point, a.door) / 1609.344)::numeric as miles) d
  where j.id = where_is.job and j.customer_id = auth.uid() and j.state = 'en_route' and s.at > now() - interval '10 minutes'
$$;

-- Arriving is only what the worker says. When their own phone was far away a moment ago, someone takes a look.
create function private.check_arrival(job uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  far numeric;
  who uuid;
begin
  select extensions.st_distance(s.point, a.door) / 1609.344, s.worker_id into far, who from private.spots s join public.job_addresses a on a.job_id = s.job_id
  where s.job_id = job and s.at > now() - interval '5 minutes';
  if far > 3 then
    insert into private.concerns (kind, member_id, job_id, detail) values ('far_start', who, job, 'Said they had arrived while their phone was ' || round(far) || ' miles away');
  end if;
end $$;
create function private.sweep_spots() returns void
language sql security definer set search_path = '' as $$
  delete from private.spots where at < now() - interval '1 hour';
  update public.job_addresses a set door = null from public.jobs j where j.id = a.job_id and a.door is not null
    and j.state in ('completed', 'cancelled', 'expired') and j.state_since < now() - interval '3 days';
$$;
select cron.schedule('sweep-spots', '11 * * * *', 'select private.sweep_spots()');

grant execute on function public.my_people, public.my_invite, public.use_invite, public.share_spot, public.stop_spot, public.where_is to authenticated;
grant execute on function public.claim_doors, public.note_door to service_role;
