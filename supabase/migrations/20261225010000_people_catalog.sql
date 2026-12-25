-- People, workers, catalog, and the settings that drive the marketplace.
-- Reads: each policy says who. Writes: only the columns granted here, or a function.
create extension if not exists postgis with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create domain public.us_state as text check (value ~ '^[A-Z]{2}$');
create domain public.us_zip as text check (value ~ '^[0-9]{5}$');

-- Settings and flags ---------------------------------------------------------------------------

create table public.settings (
  key text primary key check (key ~ '^[a-z0-9_]+$'),
  value jsonb not null,
  about text not null,
  -- Secret from clients when false, for example a fraud threshold.
  shown boolean not null default true
);
alter table public.settings enable row level security;
create policy "anyone reads shown settings" on public.settings for select using (shown);
grant select on public.settings to anon, authenticated, service_role;

insert into public.settings (key, value, about) values
  ('commission_bps', '1500', 'Standard commission in basis points. 1500 is 15%.'),
  ('commission_pro_bps', '800', 'Commission for Pro members in basis points.'),
  ('customer_fee_cents', '0', 'Fee added to the customer''s price.'),
  ('auto_release_hours', '48', 'Hours after the work is submitted before it is approved automatically.'),
  ('dispute_window_hours', '72', 'Hours after completion in which a customer can still dispute.'),
  ('address_reveal_hours', '24', 'Hours before the start when a worker who took a job without an offer sees the address.'),
  ('authorize_ahead_hours', '48', 'The earliest a card is authorized before the start.'),
  ('review_reveal_days', '14', 'Days until reviews appear if only one side has written one.'),
  ('referral_reward_cents', '0', 'Reward for a referral. Zero turns rewards off.');

insert into public.settings (key, value, about) values
  ('terms_version', '"2026-12-25"', 'The version of the terms members agree to. Changing it asks everyone to agree again.'),
  ('work_terms_version', '"2026-12-25"', 'The version of the worker agreement. Changing it asks every worker to agree again.');

create table public.feature_flags (
  id bigint generated always as identity primary key,
  key text not null check (key ~ '^[a-z0-9-]+$'),
  -- Null state means everywhere. A ZIP row beats a state row, and a state row beats everywhere.
  state public.us_state,
  zip public.us_zip,
  enabled boolean not null,
  check (zip is null or state is not null),
  unique nulls not distinct (key, state, zip)
);
alter table public.feature_flags enable row level security;
create policy "anyone reads flags" on public.feature_flags for select using (true);
grant select on public.feature_flags to anon, authenticated, service_role;

-- Off until the owner enables them.
insert into public.feature_flags (key, enabled) values
  ('childcare', false), ('senior-help', false), ('passenger-transport', false),
  -- Where we work at all. Off everywhere and on for one state or ZIP code opens just that place.
  ('service-area', true);

create function private.flag_on(flag text, in_state text, in_zip text, unset boolean default false) returns boolean
language plpgsql stable set search_path = '' as $$
begin
  return (
  select coalesce((
    select f.enabled from public.feature_flags f
    where f.key = flag and (f.state is null or f.state = in_state) and (f.zip is null or f.zip = in_zip)
    order by f.zip nulls last, f.state nulls last limit 1), unset));
end $$;

-- Catalog --------------------------------------------------------------------------------------

create table public.categories (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null unique,
  position int not null,
  enabled boolean not null default true
);
alter table public.categories enable row level security;
create policy "anyone reads enabled categories" on public.categories for select using (
  enabled and (exists (select 1 from public.feature_flags f where f.key = categories.id and f.enabled)
    or not exists (select 1 from public.feature_flags f where f.key = categories.id and f.state is null)));
grant select on public.categories to anon, authenticated, service_role;

create function private.service_words(name text, synonyms text[]) returns tsvector
language sql immutable set search_path = '' as $$
  select setweight(to_tsvector('pg_catalog.english', name), 'A')
      || setweight(to_tsvector('pg_catalog.english', array_to_string(synonyms, ' . ')), 'B')
$$;

create table public.services (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  category_id text not null references public.categories,
  name text not null unique check (length(name) between 4 and 48),
  synonyms text[] not null default '{}',
  -- 1 open, 2 in-home and pets, 3 licensed, 4 off until enabled. Prohibited work is never a row.
  tier smallint not null check (tier between 1 and 4),
  trade text,
  -- A second switch the service needs, such as passenger-transport for work that drives people.
  gate text,
  pricing text[] not null check (cardinality(pricing) > 0 and pricing <@ array['fixed', 'hourly', 'per_visit', 'offers']),
  questions jsonb not null check (jsonb_typeof(questions) = 'array'),
  photos text[] not null default '{}',
  enabled boolean not null default true,
  words tsvector generated always as (private.service_words(name, synonyms)) stored,
  check (tier <> 3 or trade is not null)
);
create index on public.services (category_id);
create index on public.services using gin (words);
alter table public.services enable row level security;
-- Shown while it is on offer somewhere: tier 4 and gated work must be switched on, the rest must not be off everywhere.
-- Booking checks the exact place.
create policy "anyone reads services on offer" on public.services for select using (
  enabled
  and (exists (select 1 from public.feature_flags f where f.key = services.category_id and f.enabled)
    or (tier < 4 and not exists (select 1 from public.feature_flags f where f.key = services.category_id and f.state is null)))
  and (gate is null or exists (select 1 from public.feature_flags f where f.key = services.gate and f.enabled)));
grant select on public.services to anon, authenticated, service_role;

-- Finds services from everyday words. Runs as the caller, so the policy above applies.
create function public.search_services(query text, max_results int default 20)
returns table (id text, name text, category text, tier smallint, score real)
language sql stable set search_path = '' as $$
  with asked as (
    select left(trim(query), 100) as said
  ), parsed as (
    -- Any matching word counts, and more matches rank higher.
    select said, replace(plainto_tsquery('pg_catalog.english', said)::text, '&', '|')::tsquery as q from asked
  ), scored as (
    select s.id, s.name, c.name as category, s.tier,
      (ts_rank('{0.1, 0.2, 0.7, 1.0}', s.words, p.q)
        + case when s.words @@ plainto_tsquery('pg_catalog.english', p.said) then 1 else 0 end
        -- Forgives typing mistakes.
        + 0.6 * greatest(
            extensions.word_similarity(lower(p.said), lower(s.name)),
            (select max(extensions.similarity(lower(p.said), lower(w))) from unnest(s.synonyms) w)))::real as score,
      s.words @@ p.q as matched
    from public.services s join public.categories c on c.id = s.category_id, parsed p
    where length(p.said) >= 2
  )
  select id, name, category, tier, score from scored
  where matched or score >= 0.27
  order by score desc, name
  limit least(greatest(max_results, 1), 50)
$$;
grant execute on function public.search_services to anon, authenticated;

-- License rules. A row does nothing until a person approves it, and it needs an official source.
create table public.license_rules (
  id bigint generated always as identity primary key,
  state public.us_state not null,
  trade text not null,
  -- Set when the rule is narrower than the whole trade.
  service_id text references public.services,
  license_required boolean not null,
  license_name text,
  source_url text not null check (source_url ~ '^https://[^/[:space:]]+'),
  status text not null default 'unconfirmed' check (status in ('unconfirmed', 'approved', 'rejected')),
  reviewed_by uuid references auth.users on delete restrict,
  reviewed_at timestamptz,
  check (status = 'unconfirmed' or (reviewed_by is not null and reviewed_at is not null)),
  check (not license_required or license_name is not null)
);
create index on public.license_rules (service_id);
create index on public.license_rules (reviewed_by);
create unique index one_approved_rule on public.license_rules (state, trade, service_id) nulls not distinct
  where status = 'approved';
alter table public.license_rules enable row level security;
create policy "members read approved rules" on public.license_rules for select to authenticated using (status = 'approved');
grant select (id, state, trade, service_id, license_required, license_name, source_url, status)
  on public.license_rules to authenticated;
grant select on public.license_rules to service_role;

-- People ---------------------------------------------------------------------------------------

-- What only the member and the server see.
create table public.accounts (
  user_id uuid primary key references auth.users on delete cascade,
  -- Erased means the member closed it: the row stays because money records point at it, and nothing in it says who they were.
  status text not null default 'active' check (status in ('active', 'suspended', 'closing', 'erased')),
  adult_attested_at timestamptz,
  terms_version text,
  terms_accepted_at timestamptz,
  -- The agreement for people who work.
  work_terms_version text,
  work_terms_accepted_at timestamptz,
  closing_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.accounts (closing_at) where closing_at is not null;
alter table public.accounts enable row level security;
create policy "members read their account" on public.accounts for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.accounts to authenticated, service_role;

-- What other people see.
create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text check (length(trim(display_name)) between 2 and 40),
  joined_on date not null default current_date
);
alter table public.profiles enable row level security;
grant select, update (display_name) on public.profiles to authenticated;
grant select on public.profiles to anon, service_role;

create function private.on_new_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.accounts (user_id) values (new.id);
  insert into public.profiles (user_id) values (new.id);
  return new;
end $$;
create trigger new_member after insert on auth.users
  for each row execute function private.on_new_member();

create function private.setting_text(name text) returns text
language plpgsql stable set search_path = '' as $$
begin
  return (
  select value #>> '{}' from public.settings where key = name);
end $$;

-- "I'm 18 or older and I agree to the terms." seen is the version on the member's screen.
create function public.agree(seen text, to_work boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  if seen is distinct from private.setting_text(case when to_work then 'work_terms_version' else 'terms_version' end) then
    raise exception 'terms_changed' using errcode = 'P0001';
  end if;
  if to_work then
    update public.accounts set work_terms_version = seen, work_terms_accepted_at = now()
    where user_id = auth.uid() and work_terms_version is distinct from seen;
  else
    update public.accounts set adult_attested_at = coalesce(adult_attested_at, now()), terms_version = seen, terms_accepted_at = now()
    where user_id = auth.uid() and (adult_attested_at is null or terms_version is distinct from seen);
  end if;
end $$;
grant execute on function public.agree to authenticated;

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null check (length(trim(label)) between 1 and 40),
  line1 text not null check (length(trim(line1)) between 3 and 100),
  line2 text check (length(line2) <= 60),
  city text not null check (length(trim(city)) between 2 and 60),
  state public.us_state not null,
  zip public.us_zip not null,
  -- Set by the server after looking the address up.
  location extensions.geography(point, 4326)
);
create index on public.addresses (user_id);
alter table public.addresses enable row level security;
create policy "members read their addresses" on public.addresses for select to authenticated
  using (user_id = (select auth.uid()));
create policy "members add their addresses" on public.addresses for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "members change their addresses" on public.addresses for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "members delete their addresses" on public.addresses for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, delete, insert (label, line1, line2, city, state, zip), update (label, line1, line2, city, state, zip)
  on public.addresses to authenticated;
grant select, update (location) on public.addresses to service_role;

create function private.forget_location() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.line1, new.city, new.state, new.zip) is distinct from (old.line1, old.city, old.state, old.zip) then
    new.location := null;
  end if;
  return new;
end $$;
create trigger address_moved before update on public.addresses
  for each row execute function private.forget_location();

-- Verification. Status only: no report contents and no copies of documents.
create table public.verifications (
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('identity', 'background')),
  status text not null check (status in ('pending', 'passed', 'review', 'failed')),
  expires_at timestamptz,
  -- What the member can do about it, as one of our own words. Never what a report says.
  problem text check (problem in ('under_18', 'document', 'document_expired', 'document_type', 'selfie', 'declined', 'stopped', 'unsure', 'not_confirmed',
    'needs_you', 'review', 'pre_adverse', 'disputed', 'adverse')),
  -- The date by which the member has to show their face again. Work stops then if they have not.
  recheck_by timestamptz,
  told_days smallint,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.verifications enable row level security;
create policy "members read their checks" on public.verifications for select to authenticated
  using (user_id = (select auth.uid()));
grant select (user_id, kind, status, problem, recheck_by, expires_at, updated_at) on public.verifications to authenticated;
grant select, insert, update on public.verifications to service_role;

create table public.worker_licenses (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null default auth.uid() references auth.users on delete cascade,
  trade text not null,
  state public.us_state not null,
  number text not null check (length(trim(number)) between 2 and 40),
  expires_on date not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  problem text check (problem in ('not_found', 'other_name', 'expired', 'wrong_trade', 'not_active', 'other')),
  added_at timestamptz not null default now(),
  told_days smallint,
  -- A renewal keeps its number, and is checked while the old one still counts.
  unique (worker_id, trade, state, number, expires_on)
);
alter table public.worker_licenses enable row level security;
create policy "workers read their licenses" on public.worker_licenses for select to authenticated
  using (worker_id = (select auth.uid()));
create policy "workers add licenses for review" on public.worker_licenses for insert to authenticated
  with check (worker_id = (select auth.uid()) and status = 'pending');
create policy "workers remove their licenses" on public.worker_licenses for delete to authenticated
  using (worker_id = (select auth.uid()));
grant select, delete, insert (trade, state, number, expires_on) on public.worker_licenses to authenticated;
grant select on public.worker_licenses to service_role;

-- Workers --------------------------------------------------------------------------------------

create table public.worker_profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  about text check (length(about) <= 600),
  state public.us_state not null,
  zip public.us_zip not null,
  radius_miles int not null default 10 check (radius_miles between 1 and 100),
  accepting boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'active', 'suspended')),
  -- The middle of the ZIP code, set by the server. Never sent to clients.
  location extensions.geography(point, 4326)
);
create index on public.worker_profiles using gist (location) where status = 'active';
alter table public.worker_profiles enable row level security;
create policy "anyone reads active workers" on public.worker_profiles for select
  using (status = 'active' or user_id = (select auth.uid()));
create policy "members start a worker profile" on public.worker_profiles for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'draft');
create policy "workers change their profile" on public.worker_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- The ZIP is left out: other people see a distance, never a place.
grant select (user_id, about, state, radius_miles, accepting, status) on public.worker_profiles to anon, authenticated;
grant insert (about, state, zip, radius_miles, accepting), update (about, state, zip, radius_miles, accepting)
  on public.worker_profiles to authenticated;
grant select, update (location) on public.worker_profiles to service_role;

create policy "anyone reads active workers' names" on public.profiles for select
  using (user_id = (select auth.uid()) or exists (
    select 1 from public.worker_profiles w where w.user_id = profiles.user_id and w.status = 'active'));
create policy "members change their name" on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.my_worker_area() returns table (state text, zip text, radius_miles int)
language sql stable security definer set search_path = '' as $$
  select w.state, w.zip, w.radius_miles from public.worker_profiles w where w.user_id = auth.uid()
$$;
grant execute on function public.my_worker_area to authenticated;

-- When this worker's checks for this kind of work run out in this state. Null means not cleared now.
create function private.cleared_until(worker uuid, tier int, trade text, service text, in_state text) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  rule public.license_rules;
  until timestamptz;
  limit_at timestamptz;
begin
  -- Work without a tier yet, or with a licensed tier but no named trade, is cleared for nobody.
  if tier is null or (tier = 3 and trade is null) then return null; end if;
  if not exists (select 1 from public.accounts a where a.user_id = worker and a.status = 'active') then
    return null;
  end if;
  select least(coalesce(v.expires_at, 'infinity'), coalesce(v.recheck_by, 'infinity')) into until from public.verifications v
  where v.user_id = worker and v.kind = 'identity' and v.status = 'passed';
  if until is null then return null; end if;

  if tier >= 2 then
    select coalesce(v.expires_at, 'infinity') into limit_at from public.verifications v
    where v.user_id = worker and v.kind = 'background' and v.status = 'passed';
    if limit_at is null then return null; end if;
    until := least(until, limit_at);
  end if;

  -- Any work that names a trade needs an approved rule. No rule means blocked.
  if trade is not null then
    select * into rule from public.license_rules r
    where r.status = 'approved' and r.state = in_state and r.trade = cleared_until.trade
      and (r.service_id is null or r.service_id = service)
    order by r.service_id nulls last limit 1;
    if not found then return null; end if;
    if rule.license_required then
      -- Good through the end of the printed date, at the earliest US midnight.
      select max((l.expires_on + 1)::timestamp at time zone 'America/New_York') into limit_at
      from public.worker_licenses l
      where l.worker_id = worker and l.status = 'approved' and l.trade = cleared_until.trade and l.state = in_state;
      if limit_at is null then return null; end if;
      until := least(until, limit_at);
    end if;
  end if;
  return case when until > now() then until end;
end $$;

-- True when the service is switched on at this place.
create function private.offered_at(service text, in_state text, in_zip text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select exists (
    select 1 from public.services s join public.categories c on c.id = s.category_id
    where s.id = service and s.enabled and c.enabled and private.flag_on('service-area', in_state, in_zip, unset := true)
      and private.flag_on(s.category_id, in_state, in_zip, unset := s.tier < 4)
      and (s.gate is null or private.flag_on(s.gate, in_state, in_zip))));
end $$;

-- When this worker stops being allowed to do this service at this place. Null means not allowed now.
create function private.qualified_until(worker uuid, service text, in_state text, in_zip text) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select private.cleared_until(worker, s.tier, s.trade, s.id, in_state) from public.services s
  where s.id = service and private.offered_at(s.id, in_state, in_zip));
end $$;

create table public.worker_services (
  worker_id uuid not null default auth.uid() references public.worker_profiles on delete cascade,
  service_id text not null references public.services,
  pricing text not null check (pricing in ('fixed', 'hourly', 'per_visit', 'offers')),
  rate_cents int check (rate_cents between 100 and 5000000),
  instant_book boolean not null default false,
  -- Set by the server. Other people see the service only while this is in the future.
  qualified_until timestamptz,
  primary key (worker_id, service_id),
  check ((pricing = 'offers') = (rate_cents is null)),
  check (not instant_book or rate_cents is not null)
);
create index on public.worker_services (service_id, worker_id);
alter table public.worker_services enable row level security;
create policy "anyone reads services a worker may do" on public.worker_services for select
  using (worker_id = (select auth.uid()) or (qualified_until > now() and exists (
    select 1 from public.worker_profiles w where w.user_id = worker_id and w.status = 'active')));
create policy "workers add services" on public.worker_services for insert to authenticated
  with check (worker_id = (select auth.uid()));
create policy "workers change services" on public.worker_services for update to authenticated
  using (worker_id = (select auth.uid())) with check (worker_id = (select auth.uid()));
create policy "workers remove services" on public.worker_services for delete to authenticated
  using (worker_id = (select auth.uid()));
-- qualified_until is left out: it would show when someone's checks run out.
grant select (worker_id, service_id, pricing, rate_cents, instant_book) on public.worker_services to anon, authenticated;
grant select on public.worker_services to service_role;
grant delete, insert (service_id, pricing, rate_cents, instant_book), update (pricing, rate_cents, instant_book)
  on public.worker_services to authenticated;

create function private.check_worker_service() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.services s where s.id = new.service_id and new.pricing = any (s.pricing)) then
    -- A recheck must never fail, or one old row would block suspensions and settings for everyone.
    if tg_op = 'UPDATE' and new.pricing = old.pricing and new.service_id = old.service_id then
      new.qualified_until := null;
      return new;
    end if;
    raise exception 'pricing_not_allowed' using errcode = '23514';
  end if;
  select private.qualified_until(new.worker_id, new.service_id, w.state, w.zip) into new.qualified_until
  from public.worker_profiles w where w.user_id = new.worker_id;
  return new;
end $$;
create trigger check_worker_service before insert or update on public.worker_services
  for each row execute function private.check_worker_service();

-- Recheck when anything the answer depends on changes. An update that sets a row to itself runs the trigger above.
create function private.recheck_worker() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  changed jsonb := to_jsonb(coalesce(new, old));
begin
  -- While an account is being deleted its profile may already be gone.
  update public.worker_services s set pricing = s.pricing
  where s.worker_id = coalesce(changed ->> 'worker_id', changed ->> 'user_id')::uuid
    and exists (select 1 from public.worker_profiles w where w.user_id = s.worker_id);
  return null;
end $$;
create trigger recheck after insert or update or delete on public.verifications
  for each row execute function private.recheck_worker();
create trigger recheck after insert or update or delete on public.worker_licenses
  for each row execute function private.recheck_worker();
create trigger recheck after update of status on public.accounts
  for each row execute function private.recheck_worker();
create trigger recheck after update of state, zip on public.worker_profiles
  for each row execute function private.recheck_worker();

-- A switch or a rule can touch every worker in the country, so only what it is about is rechecked: a few now, the rest within a minute or so.
-- Nothing waits on it: who may take a job is always worked out on the spot. This is what profile pages show.
create table private.rechecks (
  worker_id uuid not null,
  service_id text not null,
  primary key (worker_id, service_id)
);
alter table private.rechecks enable row level security;
create function private.recheck_some(most int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  with batch as (delete from private.rechecks r where (r.worker_id, r.service_id) in
      (select x.worker_id, x.service_id from private.rechecks x limit most for update skip locked) returning r.worker_id, r.service_id)
  update public.worker_services s set pricing = s.pricing from batch b where s.worker_id = b.worker_id and s.service_id = b.service_id;
end $$;

create function private.recheck_about() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}' end;
  now_is jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}' end;
begin
  insert into private.rechecks select w.worker_id, w.service_id from public.worker_services w join public.services s on s.id = w.service_id
  where case tg_table_name
    when 'license_rules' then s.trade in (was ->> 'trade', now_is ->> 'trade')
    when 'feature_flags' then 'service-area' in (was ->> 'key', now_is ->> 'key') or s.category_id in (was ->> 'key', now_is ->> 'key') or s.gate in (was ->> 'key', now_is ->> 'key')
    when 'categories' then s.category_id = now_is ->> 'id'
    else s.id = now_is ->> 'id' end
  on conflict do nothing;
  perform private.recheck_some(200);
  return null;
end $$;
create trigger recheck after insert or update or delete on public.license_rules
  for each row execute function private.recheck_about();
create trigger recheck after insert or update or delete on public.feature_flags
  for each row execute function private.recheck_about();
create trigger recheck after update of tier, trade, gate, pricing, category_id, enabled on public.services
  for each row when ((old.tier, old.trade, old.gate, old.pricing, old.category_id, old.enabled) is distinct from (new.tier, new.trade, new.gate, new.pricing, new.category_id, new.enabled))
  execute function private.recheck_about();
create trigger recheck after update of enabled on public.categories
  for each row when (old.enabled <> new.enabled) execute function private.recheck_about();

-- Tells workers which of their services are live, without saying when a check runs out.
create function public.my_live_services() returns table (service_id text, live boolean)
language sql stable security definer set search_path = '' as $$
  select s.service_id, coalesce(s.qualified_until > now(), false) from public.worker_services s where s.worker_id = auth.uid()
$$;
grant execute on function public.my_live_services to authenticated;

-- A closed or suspended account disappears from view at once. Afterwards the worker goes live again themselves.
create function private.follow_account_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active' then
    update public.worker_profiles set status = 'draft' where user_id = new.user_id and status = 'suspended';
  else
    update public.worker_profiles set status = 'suspended' where user_id = new.user_id;
  end if;
  return null;
end $$;
create trigger follow_account_status after update of status on public.accounts
  for each row when (new.status is distinct from old.status) execute function private.follow_account_status();

-- The map point belongs to the old ZIP code, so it goes when the ZIP code does.
create function private.forget_worker_point() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.location := null;
  return new;
end $$;
create trigger forget_point before update of state, zip on public.worker_profiles
  for each row when (new.zip is distinct from old.zip or new.state is distinct from old.state)
  execute function private.forget_worker_point();

create function public.go_live() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  if not exists (select 1 from public.accounts where user_id = me and status = 'active' and adult_attested_at is not null) then
    raise exception 'adult_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.accounts where user_id = me and terms_version = private.setting_text('terms_version')) then
    raise exception 'terms_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.accounts where user_id = me and work_terms_version = private.setting_text('work_terms_version')) then
    raise exception 'work_terms_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from auth.users where id = me and phone_confirmed_at is not null) then
    raise exception 'phone_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles where user_id = me and display_name is not null) then
    raise exception 'name_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.worker_services where worker_id = me and qualified_until > now()) then
    raise exception 'no_qualified_service' using errcode = 'P0001';
  end if;
  update public.worker_profiles set status = 'active' where user_id = me and status = 'draft';
end $$;
grant execute on function public.go_live to authenticated;

create table public.worker_hours (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null default auth.uid() references public.worker_profiles on delete cascade,
  -- 0 is Sunday. Times are local to the worker.
  weekday smallint not null check (weekday between 0 and 6),
  starts time not null,
  ends time not null,
  check (starts < ends)
);
create index on public.worker_hours (worker_id);
alter table public.worker_hours enable row level security;
create policy "anyone reads active workers' hours" on public.worker_hours for select
  using (worker_id = (select auth.uid()) or exists (
    select 1 from public.worker_profiles w where w.user_id = worker_id and w.status = 'active'));
create policy "workers add hours" on public.worker_hours for insert to authenticated
  with check (worker_id = (select auth.uid()));
create policy "workers change hours" on public.worker_hours for update to authenticated
  using (worker_id = (select auth.uid())) with check (worker_id = (select auth.uid()));
create policy "workers remove hours" on public.worker_hours for delete to authenticated
  using (worker_id = (select auth.uid()));
grant select on public.worker_hours to anon, authenticated, service_role;
grant delete, insert (weekday, starts, ends), update (weekday, starts, ends) on public.worker_hours to authenticated;

-- Staff ----------------------------------------------------------------------------------------

create table private.staff (
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('support', 'trust', 'finance', 'owner')),
  primary key (user_id, role)
);
alter table private.staff enable row level security;

-- Every staff function starts here. A password or code alone is not enough: it needs a second factor.
-- The code from the authenticator app counts for a working day, however long the session itself would last.
create function private.second_factor() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal' = 'aal2' and (select max((m ->> 'timestamp')::bigint) from jsonb_array_elements(auth.jwt() -> 'amr') m
    where m ->> 'method' = 'totp') > extract(epoch from now()) - 12 * 3600, false)
$$;
create function private.require_staff(needed text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.second_factor() or not exists (
    select 1 from private.staff s where s.user_id = auth.uid() and s.role in (needed, 'owner')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create table private.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  target text not null,
  before jsonb,
  after jsonb
);
create index on private.audit_log (target, at);
alter table private.audit_log enable row level security;

create function private.refuse_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'append_only' using errcode = '42501';
end $$;
create trigger append_only before update or delete on private.audit_log
  for each row execute function private.refuse_change();
create trigger append_only_truncate before truncate on private.audit_log
  for each statement execute function private.refuse_change();

create function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'words' end;
  now_is jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'words' end;
begin
  insert into private.audit_log (actor, action, target, before, after)
  values (auth.uid(), lower(tg_op), tg_table_name || ':' || (coalesce(now_is, was) ->> tg_argv[0]), was, now_is);
  return null;
end $$;
create trigger audit after insert or update or delete on public.settings
  for each row execute function private.audit('key');
create trigger audit after insert or update or delete on public.feature_flags
  for each row execute function private.audit('key');
create trigger audit after insert or update or delete on public.license_rules
  for each row execute function private.audit('id');
create trigger audit after insert or update or delete on private.staff
  for each row execute function private.audit('user_id');
