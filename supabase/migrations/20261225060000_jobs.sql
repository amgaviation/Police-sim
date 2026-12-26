-- The core loop: post, offer, book, do the job, approve, review.
-- Nothing here can be written directly. Every change goes through a function that checks who is asking and the job's state.

create extension if not exists btree_gist with schema extensions;

insert into public.settings (key, value, about) values
  ('default_job_minutes', '60', 'Time set aside for a job when nobody says how long it takes.'),
  ('no_show_minutes', '15', 'Minutes after the agreed start when the other side can report a no-show.');
insert into public.settings (key, value, about, shown) values
  ('stalled_job_hours', '48', 'Hours after the planned end before unfinished work becomes a dispute, or a job that never started is cancelled.', false),
  ('worker_drop_limit', '3', 'Jobs a worker can drop in 30 days after seeing the address before instant taking is turned off for them.', false),
  ('lookups_per_hour', '600', 'Searches for workers in an hour by one member, or from one internet address without signing in. A phone company can put thousands of phones behind one.', false),
  ('posts_per_day', '20', 'Jobs one member can post or book in a day.', false),
  ('offers_per_day', '60', 'Offers one worker can send in a day.', false),
  ('messages_per_hour', '200', 'Messages one member can send in an hour.', false),
  ('photos_per_day', '100', 'Photos one member can add in a day.', false),
  ('video_seconds', '30', 'The longest video, in seconds.', true),
  ('now_hours', '4', 'Hours in which someone has to arrive when a job is posted for right away.', true);

alter table public.worker_profiles add column time_zone text not null default 'America/New_York'
  check ((timestamptz '2020-01-01 00:00Z' at time zone time_zone) is not null);
-- The server sets it from the ZIP code.
grant select (time_zone) on public.worker_profiles to anon, authenticated;
alter table public.worker_services add column minutes int not null default 60 check (minutes between 15 and 720);
grant select (minutes), insert (minutes), update (minutes) on public.worker_services to authenticated;
grant select (minutes) on public.worker_services to anon;

-- Workers sit near the middle of their ZIP code.
create function private.place_worker() returns trigger
language plpgsql security definer set search_path = '' as $$
declare place record;
begin
  select * into place from private.zip_place(new.zip);
  if place.point is null or not new.state = any (place.states) then
    raise exception 'zip_not_in_state' using errcode = 'P0001';
  end if;
  new.location := private.blurred(place.point, new.user_id || new.zip);
  new.time_zone := place.time_zone;
  return new;
end $$;
drop trigger forget_point on public.worker_profiles;
drop function private.forget_worker_point();
create trigger place_worker before insert or update of state, zip on public.worker_profiles
  for each row execute function private.place_worker();

-- Blocking, both ways -------------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null default auth.uid() references auth.users on delete cascade,
  blocked_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index on public.blocks (blocked_id);
alter table public.blocks enable row level security;
create policy "members read their blocks" on public.blocks for select to authenticated using (blocker_id = (select auth.uid()));
create policy "members unblock" on public.blocks for delete to authenticated using (blocker_id = (select auth.uid()));
-- Adding one goes through block_member(), which also ends what the two had planned.
grant select, delete on public.blocks to authenticated;

create function private.blocked(a uuid, b uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select exists (select 1 from public.blocks x
    where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a)));
end $$;

-- Jobs -----------------------------------------------------------------------------------------

create table private.job_transitions (
  action text primary key,
  from_state text not null,
  to_state text not null,
  actors text[] not null
);
alter table private.job_transitions enable row level security;
-- Copied from packages/shared/src/job-state.ts. A test keeps them equal.
insert into private.job_transitions (action, from_state, to_state, actors) values
  ('publish', 'draft', 'open', '{customer,system}'),
  ('discard', 'draft', 'cancelled', '{customer}'),
  ('hold', 'draft', 'held', '{system}'),
  ('release_hold', 'held', 'open', '{system,admin}'),
  ('reject_hold', 'held', 'cancelled', '{system,admin}'),
  ('withdraw_held', 'held', 'cancelled', '{customer}'),
  ('book_direct', 'draft', 'booked', '{customer,system}'),
  ('accept_offer', 'open', 'booked', '{customer}'),
  ('take_open', 'open', 'booked', '{worker}'),
  ('withdraw', 'open', 'cancelled', '{customer,system,admin}'),
  ('expire', 'open', 'expired', '{system}'),
  ('head_out', 'booked', 'en_route', '{worker}'),
  ('start_booked', 'booked', 'in_progress', '{worker}'),
  ('start_arrived', 'en_route', 'in_progress', '{worker}'),
  ('reopen_booked', 'booked', 'open', '{worker,system,admin}'),
  ('reopen_en_route', 'en_route', 'open', '{worker,system,admin}'),
  ('cancel_booked', 'booked', 'cancelled', '{customer,worker,system,admin}'),
  ('cancel_en_route', 'en_route', 'cancelled', '{customer,worker,system,admin}'),
  ('submit', 'in_progress', 'submitted', '{worker}'),
  ('request_fix', 'submitted', 'in_progress', '{customer}'),
  ('approve', 'submitted', 'completed', '{customer}'),
  ('auto_release', 'submitted', 'completed', '{system}'),
  ('dispute_in_progress', 'in_progress', 'disputed', '{customer,worker,system,admin}'),
  ('dispute_submitted', 'submitted', 'disputed', '{customer,worker,admin}'),
  ('dispute_completed', 'completed', 'disputed', '{customer,admin}'),
  ('resolve_complete', 'disputed', 'completed', '{admin}'),
  ('resolve_cancel', 'disputed', 'cancelled', '{admin}');

create table public.jobs (
  -- Chosen by the phone, so sending the same post twice makes one job.
  id uuid primary key,
  customer_id uuid not null references auth.users on delete restrict,
  worker_id uuid references auth.users on delete restrict,
  -- Null for "Something else".
  service_id text references public.services,
  title text not null check (length(trim(title)) between 4 and 80),
  details text not null default '' check (length(details) <= 1000),
  answers jsonb not null default '{}',
  state text not null default 'draft' check (state in ('draft', 'held', 'open', 'booked', 'en_route', 'in_progress',
    'submitted', 'disputed', 'completed', 'cancelled', 'expired')),
  held_for text check (held_for in ('tier', 'words', 'license')),
  tier smallint check (tier between 1 and 4),
  trade text,
  -- What the customer offers while it is open, then what was agreed. The total for hourly work is the rate times the hours.
  pricing text not null check (pricing in ('fixed', 'hourly', 'per_visit', 'offers')),
  price_cents int check (price_cents between 500 and 5000000),
  hours numeric(4, 1) check (hours between 0.5 and 99),
  -- What the customer first offered, for when a worker drops out.
  asked_cents int,
  asked_hours numeric(4, 1),
  fee_cents int not null default 0 check (fee_cents >= 0),
  -- Our share, fixed when the job is booked so a later change to the rate cannot touch it.
  commission_bps int check (commission_bps between 0 and 10000),
  -- The customer's window for arrival, then the agreed time inside it.
  earliest timestamptz not null,
  latest timestamptz not null,
  starts_at timestamptz,
  ends_at timestamptz,
  city text not null,
  in_state public.us_state not null,
  zip public.us_zip not null,
  point extensions.geography(point, 4326) not null,
  -- The clock at the address.
  time_zone text not null,
  first_come boolean not null default false,
  -- Needed as soon as someone can come.
  asap boolean not null default false,
  -- The repeating or weather plan it is one visit of.
  plan_id uuid,
  -- What the phone sent, to tell a resend from an edited copy.
  sent_hash text not null,
  -- Back for a fix. It no longer holds a place in the worker's calendar.
  fixing boolean not null default false,
  -- How it was booked decides what happens when the worker drops out, and when the address shows.
  booked_by text check (booked_by in ('offer', 'take', 'direct')),
  created_at timestamptz not null default now(),
  booked_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  state_since timestamptz not null default now(),
  check (earliest <= latest),
  check (starts_at < ends_at),
  check (worker_id <> customer_id),
  check (not first_come or price_cents is not null),
  check (state in ('draft', 'held', 'open', 'cancelled', 'expired')
    or (worker_id is not null and starts_at is not null and ends_at is not null and price_cents is not null and booked_by is not null)),
  -- One person cannot be in two places.
  constraint worker_is_free exclude using gist (worker_id with =, tstzrange(starts_at, ends_at) with &&)
    where (state in ('booked', 'en_route', 'in_progress') and not fixing)
);
create index on public.jobs (customer_id, created_at desc);
create index on public.jobs (worker_id, starts_at desc);
create index on public.jobs (service_id);
create index on public.jobs (created_at desc);
create index on public.jobs (completed_at) where state = 'completed';
create index on public.jobs (worker_id) where state = 'completed';
create index on public.jobs using gist (point) where state = 'open';
create index on public.jobs (state, latest) where state not in ('completed', 'cancelled', 'expired');
alter table public.jobs enable row level security;
create policy "both sides read their job" on public.jobs for select to authenticated
  using (customer_id = (select auth.uid()) or worker_id = (select auth.uid()));
grant select (id, customer_id, worker_id, service_id, title, details, answers, state, held_for, tier, pricing, price_cents,
  hours, fee_cents, earliest, latest, starts_at, ends_at, city, in_state, zip, time_zone, first_come, asap, plan_id, booked_by, created_at,
  booked_at, submitted_at, completed_at, state_since) on public.jobs to authenticated;
grant select on public.jobs to service_role;

-- The exact address, copied so later edits to a saved address change nothing here. Workers read it through job_address().
create table public.job_addresses (
  job_id uuid primary key references public.jobs on delete cascade,
  line1 text not null,
  line2 text,
  access_notes text check (length(access_notes) <= 500)
);
alter table public.job_addresses enable row level security;
create policy "customers read their job's address" on public.job_addresses for select to authenticated using (exists (
  select 1 from public.jobs j where j.id = job_id and j.customer_id = (select auth.uid())));
grant select on public.job_addresses to authenticated, service_role;

create table private.address_views (
  job_id uuid not null references public.jobs on delete cascade,
  worker_id uuid not null references auth.users on delete cascade,
  first_seen_at timestamptz not null default now(),
  dropped_at timestamptz,
  primary key (job_id, worker_id)
);
create index on private.address_views (worker_id, dropped_at);
alter table private.address_views enable row level security;

-- What staff should look at.
create table private.concerns (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  member_id uuid references auth.users on delete cascade,
  job_id uuid references public.jobs on delete cascade,
  -- The photo, message, or report it is about.
  item uuid,
  detail text,
  urgent boolean not null default false,
  closed_at timestamptz,
  closed_by uuid,
  note text
);
create index on private.concerns (urgent desc, at) where closed_at is null;
create index on private.concerns (member_id);
create index on private.concerns (job_id);
alter table private.concerns enable row level security;

create table public.job_events (
  id bigint generated always as identity primary key,
  job_id uuid not null references public.jobs on delete cascade,
  at timestamptz not null default now(),
  action text not null,
  actor text not null check (actor in ('customer', 'worker', 'system', 'admin')),
  actor_id uuid,
  -- The worker at the time, so someone who dropped out does not show in what the next worker reads.
  worker_id uuid,
  reason text check (reason in ('changed_mind', 'found_someone', 'schedule', 'price', 'safety', 'no_show', 'unwell', 'other', 'stalled', 'weather')),
  note text check (length(note) <= 500)
);
create index on public.job_events (job_id, id);
alter table public.job_events enable row level security;
create policy "both sides read the job's history" on public.job_events for select to authenticated using (exists (
  select 1 from public.jobs j where j.id = job_id
    and (j.customer_id = (select auth.uid()) or (j.worker_id = (select auth.uid()) and job_events.worker_id = j.worker_id))));
grant select (id, job_id, at, action, actor, reason, note) on public.job_events to authenticated;
grant select on public.job_events to service_role;
-- Only a note can go, when the person who wrote it deletes their account.
create trigger append_only before update on public.job_events for each row
  when (new.note is not null or to_jsonb(new) - 'note' <> to_jsonb(old) - 'note') execute function private.refuse_change();

create table public.offers (
  id uuid primary key,
  job_id uuid not null references public.jobs on delete cascade,
  worker_id uuid not null references auth.users on delete restrict,
  price_cents int not null check (price_cents between 500 and 5000000),
  hours numeric(4, 1) check (hours between 0.5 and 99),
  starts_at timestamptz not null,
  minutes int not null check (minutes between 15 and 20160),
  -- Work over more than a day is paid in stages: [{"title", "cents", "starts_at"}].
  stages jsonb,
  message text not null default '' check (length(message) <= 500),
  state text not null default 'sent' check (state in ('sent', 'withdrawn', 'declined', 'accepted', 'lapsed')),
  sent_at timestamptz not null default now()
);
create unique index one_live_offer on public.offers (job_id, worker_id) where state = 'sent';
create index on public.offers (worker_id, sent_at desc);
create index on public.offers (job_id);
alter table public.offers enable row level security;
create policy "workers read their offers" on public.offers for select to authenticated using (worker_id = (select auth.uid()));
create policy "customers read offers on their jobs" on public.offers for select to authenticated using (exists (
  select 1 from public.jobs j where j.id = job_id and j.customer_id = (select auth.uid())));
grant select on public.offers to authenticated, service_role;

create table public.job_invites (
  job_id uuid not null references public.jobs on delete cascade,
  worker_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now(),
  primary key (job_id, worker_id)
);
create index on public.job_invites (worker_id);
alter table public.job_invites enable row level security;
create policy "workers read their invites" on public.job_invites for select to authenticated using (worker_id = (select auth.uid()));
create policy "customers read invites to their jobs" on public.job_invites for select to authenticated using (exists (
  select 1 from public.jobs j where j.id = job_id and j.customer_id = (select auth.uid())));
grant select on public.job_invites to authenticated, service_role;

-- Chat -----------------------------------------------------------------------------------------

-- One conversation per job and worker.
create table public.threads (
  job_id uuid not null references public.jobs on delete cascade,
  worker_id uuid not null references auth.users on delete cascade,
  customer_id uuid not null references auth.users on delete cascade,
  last_at timestamptz not null default now(),
  last_body text,
  last_from uuid,
  customer_read_at timestamptz not null default now(),
  worker_read_at timestamptz not null default now(),
  primary key (job_id, worker_id)
);
create index on public.threads (worker_id, last_at desc);
create index on public.threads (customer_id, last_at desc);
alter table public.threads enable row level security;
create policy "both sides read their conversation" on public.threads for select to authenticated
  using (customer_id = (select auth.uid()) or worker_id = (select auth.uid()));
grant select on public.threads to authenticated, service_role;

create table public.messages (
  id uuid primary key,
  job_id uuid not null,
  worker_id uuid not null,
  sender_id uuid not null references auth.users on delete cascade,
  body text not null check (length(trim(body)) between 1 and 2000),
  -- Shown to both sides with a warning: it mentions paying outside the app, or had contact details taken out.
  flag text check (flag in ('payment', 'contact')),
  sent_at timestamptz not null default clock_timestamp(),
  foreign key (job_id, worker_id) references public.threads on delete cascade
);
create index on public.messages (job_id, worker_id, sent_at desc);
create index on public.messages (sender_id);
alter table public.messages enable row level security;
create policy "both sides read their messages" on public.messages for select to authenticated using (exists (
  select 1 from public.threads t where t.job_id = messages.job_id and t.worker_id = messages.worker_id
    and (t.customer_id = (select auth.uid()) or t.worker_id = (select auth.uid()))));
grant select on public.messages to authenticated, service_role;

-- Reviews --------------------------------------------------------------------------------------

create table public.reviews (
  job_id uuid not null references public.jobs on delete restrict,
  author_id uuid not null references auth.users on delete restrict,
  subject_id uuid not null references auth.users on delete restrict,
  -- True when it is about the worker.
  of_worker boolean not null,
  stars smallint not null check (stars between 1 and 5),
  body text not null default '' check (length(body) <= 1000),
  written_at timestamptz not null default now(),
  -- Null until both sides have written or the wait is over.
  shown_at timestamptz,
  -- Names a review on a public page without naming the job.
  id uuid not null unique default gen_random_uuid(),
  primary key (job_id, author_id)
);
create index on public.reviews (subject_id, shown_at desc);
create index on public.reviews (author_id);
create index on public.reviews (written_at) where shown_at is null;
alter table public.reviews enable row level security;
create policy "anyone reads shown reviews of active workers" on public.reviews for select
  using (author_id = (select auth.uid()) or (shown_at is not null and (subject_id = (select auth.uid())
    or (of_worker and exists (select 1 from public.worker_profiles w where w.user_id = subject_id and w.status = 'active')))));
-- Who wrote it stays off the public page: a name and a job together say where someone lives.
-- The two people on a job read theirs through job_reviews().
grant select (id, subject_id, of_worker, stars, body, shown_at) on public.reviews to anon, authenticated;
grant select on public.reviews to service_role;

-- Photos ---------------------------------------------------------------------------------------

create table public.job_photos (
  id uuid primary key,
  job_id uuid not null references public.jobs on delete cascade,
  added_by uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('job', 'before', 'after')),
  -- Pending until the server has removed the hidden data and stored the clean copy.
  ready boolean not null default false,
  -- Stored, and waiting for a person to look at it.
  held boolean not null default false,
  video boolean not null default false,
  added_at timestamptz not null default now(),
  -- The try that is storing it right now.
  claim uuid,
  claimed_at timestamptz
);
create index on public.job_photos (job_id);
create index on public.job_photos (added_by);
alter table public.job_photos enable row level security;

-- Helpers --------------------------------------------------------------------------------------

create function private.fail(problem text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', problem using errcode = 'P0001';
end $$;

-- Who is asking, once they may post or work.
-- settling lets someone who is suspended or leaving finish money matters, and nothing else.
create function private.require_member(settling boolean default false) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  if settling and exists (select 1 from public.accounts where user_id = me and status in ('suspended', 'closing')) and private.unsettled(me) then return me; end if;
  perform private.check_member(me);
  return me;
end $$;

-- What a member needs before they post or work. Also asked of someone whose plan makes a job while they are away.
create function private.check_member(me uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.accounts where user_id = me and status = 'active') then
    raise exception 'account_closed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.accounts where user_id = me and adult_attested_at is not null) then
    perform private.fail('adult_required');
  end if;
  if not exists (select 1 from public.accounts where user_id = me and terms_version = private.setting_text('terms_version')) then
    perform private.fail('terms_required');
  end if;
  if not exists (select 1 from public.profiles where user_id = me and display_name is not null) then
    perform private.fail('name_required');
  end if;
  if not exists (select 1 from auth.users where id = me and phone_confirmed_at is not null) then
    perform private.fail('phone_required');
  end if;
end $$;

-- Nobody works under an agreement they have not read, even if they agreed to an earlier one.
create function private.require_worker(worker uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.accounts a where a.user_id = worker and a.work_terms_version = private.setting_text('work_terms_version')) then
    perform private.fail('work_terms_required');
  end if;
end $$;

-- True when this worker's checks cover this job through its last possible start.
create function private.may_do(worker uuid, j public.jobs) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select worker <> j.customer_id and not private.blocked(worker, j.customer_id)
    and exists (select 1 from public.worker_profiles w where w.user_id = worker and w.status = 'active')
    -- A switch turned off later never strands two people who already have a booking.
    and (j.state not in ('draft', 'held', 'open') or case when j.service_id is null then private.flag_on('service-area', j.in_state, j.zip, unset := true)
      else private.offered_at(j.service_id, j.in_state, j.zip) end)
    and coalesce(private.cleared_until(worker, j.tier, j.trade, j.service_id, j.in_state)
      > greatest(now(), coalesce(j.starts_at, j.latest)), false));
end $$;

-- Tells a member's phones that something changed. It carries no content: the phone reads what it is allowed to.
create function private.ping(member uuid, about text, job uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if member is null then return; end if;
  perform realtime.send(jsonb_build_object('about', about, 'job', job), 'changed', 'member:' || member::text, true);
end $$;
create policy "members listen to their own channel" on realtime.messages for select to authenticated
  using (extension = 'broadcast' and realtime.topic() = 'member:' || (select auth.uid())::text);

-- The only way a job changes state.
create function private.move_job(job uuid, act text, actor text, actor_id uuid, reason text default null, note text default null)
returns public.jobs
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  t private.job_transitions;
begin
  select * into j from public.jobs where id = job for update;
  select * into t from private.job_transitions x where x.action = act and x.from_state = j.state and move_job.actor = any (x.actors);
  if t.action is null then perform private.fail('not_possible_now'); end if;
  insert into public.job_events (job_id, action, actor, actor_id, worker_id, reason, note)
  values (job, act, move_job.actor, move_job.actor_id, j.worker_id, move_job.reason, nullif(trim(move_job.note), ''));
  update public.jobs set state = t.to_state, state_since = now(),
    submitted_at = case when t.to_state = 'submitted' then now() else submitted_at end,
    completed_at = case when t.to_state = 'completed' then now() else completed_at end
  where id = job returning * into j;
  perform private.money_follows(j, act, move_job.actor, move_job.reason);
  -- Where a worker is matters only while they are on the way.
  if t.from_state = 'en_route' then delete from private.spots s where s.job_id = job; end if;
  if t.to_state in ('cancelled', 'expired', 'booked') then
    update public.offers o set state = 'lapsed' where o.job_id = job and o.state = 'sent';
    perform private.ping(o.worker_id, 'job', job) from (
      select x.worker_id from public.offers x where x.job_id = job and x.state = 'lapsed') o;
  end if;
  perform private.ping(j.customer_id, 'job', job);
  perform private.ping(j.worker_id, 'job', job);
  perform private.tell_move(j, act, move_job.actor, move_job.reason);
  return j;
end $$;

-- The caller's own job, locked. side is 'customer' or 'worker'.
create function private.my_job(job uuid, side text) returns public.jobs
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  if auth.uid() is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  select * into j from public.jobs x where x.id = job
    and case side when 'customer' then x.customer_id else x.worker_id end = auth.uid() for update;
  if j.id is null then raise exception 'not_your_job' using errcode = '42501'; end if;
  return j;
end $$;

-- Booking two people together and one blocking the other cannot happen at the same moment.
create function private.lock_pair(a uuid, b uuid) returns void
language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(least(a, b) || ':' || greatest(a, b), 1))
$$;

create function private.open_thread(job uuid, worker uuid, customer uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.threads (job_id, worker_id, customer_id) values (job, worker, customer) on conflict do nothing
$$;

-- Books a job for a worker. The caller has locked the job and checked the price.
create function private.book(job uuid, act text, actor text, worker uuid, price int, job_hours numeric, start timestamptz, minutes int,
  stages jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  select * into j from public.jobs where id = job;
  if start < j.earliest or start > j.latest or start < now() - interval '5 minutes' then perform private.fail('time_not_in_window'); end if;
  -- Checked against the agreed time, not the end of the window.
  j.starts_at := start;
  perform private.lock_pair(worker, j.customer_id);
  if not private.may_do(worker, j) then perform private.fail('worker_not_cleared'); end if;
  -- The customer learns only that this person cannot take it. The worker learns what to do.
  begin
    perform private.require_worker(worker);
  exception when raise_exception then
    perform private.fail(case actor when 'worker' then 'work_terms_required' else 'worker_not_cleared' end);
  end;
  perform private.check_payer(j.customer_id, worker);
  perform private.check_stages(stages, price, start, minutes);
  begin
    update public.jobs set worker_id = worker, price_cents = price, hours = job_hours, starts_at = start,
      ends_at = start + make_interval(mins => minutes), booked_at = now(),
      booked_by = case act when 'accept_offer' then 'offer' when 'take_open' then 'take' else 'direct' end,
      fee_cents = case act when 'take_open' then fee_cents else private.setting_int('customer_fee_cents') end, commission_bps = private.commission_for(worker)
    where id = job;
    perform private.move_job(job, act, actor, auth.uid());
  exception when exclusion_violation then
    perform private.fail('worker_busy');
  end;
  perform private.plan_payments(job, stages);
  perform private.open_thread(job, worker, j.customer_id);
end $$;

-- Words that change who may do a job, or whether anyone may --------------------------------------

create table private.word_rules (
  id bigint generated always as identity primary key,
  -- Matched at the start of a word, ignoring case.
  pattern text not null unique,
  tier smallint not null check (tier in (2, 3, 4, 5)),
  about text not null
);
alter table private.word_rules enable row level security;
create trigger audit after insert or update or delete on private.word_rules for each row execute function private.audit('id');
insert into private.word_rules (pattern, tier, about) values
  ('(buy|sell|get|bring|deliver|ship|build|make|print) (me )?(a |an |some |my )?(guns?|firearms?|rifles?|pistols?|ammo|ammunition|silencers?|explosives?|bombs?)\M(?! ?(safe|rack|cabinet|case))', 5, 'Weapons'),
  ('ghost guns?\M', 5, 'Weapons'),
  ('(buy|sell|get|bring|deliver|grow|cook) (me )?(some |my )?(weed|marijuana|cocaine|heroin|meth|fentanyl|mdma|molly|shrooms|pills|drugs)\M(?! ?(killer|whack|eat|trim|barrier|puller|spray|and feed))', 5, 'Drugs'),
  ('(escorts\M|escort service|erotic|nude|sexual|happy ending|onlyfans|(hire|book|send) (me )?(a |some )?strippers?\M|sensual)', 5, 'Sexual services'),
  ('(asbestos|lead paint|black mold|biohazard|crime scene|radon|mercury spill|septic waste|hazardous (waste|material|chemical))', 5, 'Hazardous materials'),
  ('(legal advice|write my will|represent me in court|divorce papers|immigration papers)', 5, 'Legal advice'),
  ('(give (me |him |her )?(a |an )?(injection|shot|iv)\M|inject (me|him|her|my)\M|draw (my |his |her )?blood|wound care|catheter|botox|prescribe|(remove|take out) (my |his |her )?stitches|insulin|diagnose (me|him|her|my (rash|pain|symptom|cough|mole|kid|child|son|daughter|mom|dad))\M)', 5, 'Medical care'),
  ('((break into (?!my)|steal\M|fake ids?\M|forge\M|hack (into|someone|my (ex|wife|husband))|follow my (wife|husband|girlfriend|boyfriend|ex)\M|spy on|beat up (him|her|someone|my (ex|neighbor|boss))\M|take my (test|exam)\M|write my essay))', 5, 'Illegal or harmful'),
  ('(babysit|nanny|child ?care|watch my (kid|son|daughter|baby|child|toddler)|pick up my (kid|son|daughter|child))', 4, 'Childcare'),
  ('(elder ?care|caregiver|bathe (me|my (mom|dad|mother|father|grand|wife|husband|parent))|look after my (mom|dad|mother|father|grand)|senior care)', 4, 'Senior help'),
  ('(drive me|give me a ride|ride to the|taxi\M|chauffeur)', 4, 'Passenger transport'),
  ('(electric|wiring|outlet|breaker|plumb|pipe|gas line|furnace|water heater|hvac|air condition|roof|foundation|demolish|load.?bearing|pesticide|exterminat|locksmith|tree removal|weld)', 3, 'Often licensed'),
  ('(inside (my|the) (house|home|apartment)|my (dog|cat|pet)|house ?sit|clean my|bedroom|kitchen|bathroom)', 2, 'In the home, or pets');

-- The strictest rule the words touch, or null when none do.
create function private.words_tier(said text) returns int
language sql stable security definer set search_path = '' as $$
  select max(r.tier) from private.word_rules r where said ~* ('\m' || r.pattern)
$$;

-- The answers people type themselves. The rest are our own words.
create function private.typed_answers(service text, answers jsonb) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(string_agg(answers ->> (q ->> 'id'), ' . '), '')
  from public.services s, jsonb_array_elements(s.questions) q
  where s.id = service and q ->> 'type' not in ('one', 'many', 'number', 'yes_no')
$$;

-- Keeps only answers to questions the service asks, in the shape it asks for.
create function private.check_answers(service text, answers jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q jsonb;
  a jsonb;
  kept jsonb := '{}';
begin
  if answers is null or jsonb_typeof(answers) <> 'object' then return kept; end if;
  for q in select x from public.services s, jsonb_array_elements(s.questions) x where s.id = service loop
    a := answers -> (q ->> 'id');
    if a is null or a = 'null' then continue; end if;
    if not (case q ->> 'type'
      when 'one' then q -> 'options' ? (a #>> '{}') and jsonb_typeof(a) = 'string'
      when 'many' then jsonb_typeof(a) = 'array' and (q -> 'options') @> a
      when 'number' then jsonb_typeof(a) = 'number' and (a #>> '{}')::numeric between 0 and 1000000
      when 'yes_no' then jsonb_typeof(a) = 'boolean'
      else jsonb_typeof(a) = 'string' and length(a #>> '{}') <= 500 end) then
      perform private.fail('bad_answer');
    end if;
    kept := kept || jsonb_build_object(q ->> 'id', a);
  end loop;
  return kept;
end $$;

-- Posting --------------------------------------------------------------------------------------

-- Creates the job in draft. Returns false when this phone already sent it.
create function private.draft_job(me uuid, new_id uuid, service text, title text, details text, answers jsonb, address uuid,
  access_notes text, earliest timestamptz, latest timestamptz, pricing text, price int, job_hours numeric, first_come boolean, hash text,
  asap boolean default false, plan uuid default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  svc public.services;
  home public.addresses;
  place record;
begin
  perform pg_advisory_xact_lock(hashtextextended(new_id::text, 0));
  if exists (select 1 from public.jobs where id = new_id) then
    if exists (select 1 from public.jobs where id = new_id and customer_id = me and sent_hash = hash) then return false; end if;
    -- It arrived the first time, and then someone changed it before trying again.
    if exists (select 1 from public.jobs where id = new_id and customer_id = me) then perform private.fail('already_sent'); end if;
    raise exception 'not_your_job' using errcode = '42501';
  end if;
  if plan is null and not private.within_limit('post:' || me, private.setting_int('posts_per_day'), '1 day') then perform private.fail('too_many'); end if;
  if asap then
    earliest := now();
    latest := now() + make_interval(hours => private.setting_int('now_hours'));
  end if;
  select * into home from public.addresses a where a.id = address and a.user_id = me;
  if home.id is null then perform private.fail('address_required'); end if;
  -- The ZIP code decides which state's license rules apply, so it has to agree with the state.
  select * into place from private.zip_place(home.zip);
  if place.point is null or not home.state = any (place.states) then perform private.fail('zip_not_in_state'); end if;
  if not private.flag_on('service-area', home.state, home.zip, unset := true) then perform private.fail('not_offered_here'); end if;
  if latest < now() or latest > now() + interval '180 days' or latest - earliest > interval '24 hours' then
    perform private.fail('bad_time');
  end if;
  if service is not null then
    select * into svc from public.services s where s.id = service;
    if svc.id is null or not private.offered_at(service, home.state, home.zip) then perform private.fail('not_offered_here'); end if;
    if not pricing = any (svc.pricing) and pricing <> 'offers' then perform private.fail('pricing_not_allowed'); end if;
  elsif private.words_tier(title || ' . ' || details) = 5 then
    perform private.fail('not_allowed');
  end if;
  perform private.keep_it_here(concat_ws(' . ', title, details, private.typed_answers(service, answers)), false);
  -- Someone may take it at any moment, so it has to be ready to pay for, and short enough for one payment.
  if first_come then
    perform private.check_payer(me);
    if job_hours > 24 then perform private.fail('needs_stages'); end if;
  end if;
  if (pricing = 'offers') <> (price is null) or (pricing = 'hourly') <> (job_hours is not null) then
    perform private.fail('bad_price');
  end if;
  insert into public.jobs (id, customer_id, service_id, title, details, answers, tier, trade, pricing, price_cents, hours, asked_cents, asked_hours,
    earliest, latest, city, in_state, zip, point, time_zone, first_come, fee_cents, sent_hash, asap, plan_id)
  values (new_id, me, service, coalesce(svc.name, trim(title)), trim(details),
    case when service is null then '{}' else private.check_answers(service, answers) end,
    svc.tier, svc.trade, pricing, price, job_hours, price, job_hours, greatest(earliest, now()), latest,
    home.city, home.state, home.zip, private.blurred(place.point, me || home.zip), place.time_zone, first_come,
    -- Taking it books it, so the price the customer agrees to now already includes our fee.
    case when first_come then private.setting_int('customer_fee_cents') else 0 end, hash, asap, plan);
  insert into public.job_addresses values (new_id, home.line1, home.line2, nullif(trim(access_notes), ''));
  return true;
end $$;

-- For hourly work, price is the total: rate times hours. Returns the job's state.
create function public.post_job(new_id uuid, service text, title text, details text, answers jsonb, address uuid,
  access_notes text, earliest timestamptz, latest timestamptz, pricing text, price int, job_hours numeric,
  first_come boolean default false, invite uuid[] default '{}', soon boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  asked uuid;
begin
  if private.draft_job(me, new_id, service, title, details, answers, address, access_notes, earliest, latest, pricing, price,
    job_hours, first_come, md5(jsonb_build_array(service, title, details, answers, address, access_notes, earliest, latest, pricing, price,
      job_hours, first_come, invite, soon)::text), soon) then
    if cardinality(invite) > 5 then perform private.fail('too_many'); end if;
    foreach asked in array invite loop
      insert into public.job_invites (job_id, worker_id)
      select new_id, w.user_id from public.worker_profiles w
      where w.user_id = asked and w.status = 'active' and w.user_id <> me and not private.blocked(me, asked)
      on conflict do nothing;
    end loop;
    perform private.publish_job(new_id, 'customer', me);
  end if;
  return (select state from public.jobs where id = new_id);
end $$;

-- Shows a drafted job to workers, or holds it for a person first.
create function private.publish_job(job uuid, actor text, me uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  said int;
  why text;
begin
  select * into j from public.jobs where id = job;
  said := private.words_tier(case when j.service_id is null then j.title else private.typed_answers(j.service_id, j.answers) end || ' . ' || j.details);
  if j.service_id is null then
    -- Only clear words settle it. Everything else waits for a person.
    if said = 2 then update public.jobs set tier = 2 where id = job; else why := 'tier'; end if;
  elsif said > greatest(3, j.tier) then
    why := 'words';
  elsif j.trade is not null and not exists (select 1 from public.license_rules r where r.status = 'approved'
    and r.state = j.in_state and r.trade = j.trade and (r.service_id is null or r.service_id = j.service_id)) then
    why := 'license';
  end if;
  if why is null then
    perform private.move_job(job, 'publish', actor, me);
    perform private.tell_invited(job);
    perform private.tell_nearby(job);
  else
    update public.jobs set held_for = why where id = job;
    perform private.move_job(job, 'hold', 'system', null);
  end if;
end $$;

create function private.tell_invited(job uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i record;
begin
  -- Someone who cannot take this job is not asked.
  delete from public.job_invites v using public.jobs j
  where v.job_id = job and j.id = job and not private.may_do(v.worker_id, j);
  for i in select v.worker_id, j.customer_id from public.job_invites v join public.jobs j on j.id = v.job_id where v.job_id = job loop
    perform private.open_thread(job, i.worker_id, i.customer_id);
    perform private.tell_invite(job, i.worker_id);
  end loop;
end $$;

create function public.invite_worker(job uuid, worker uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs := private.my_job(job, 'customer');
begin
  if j.state <> 'open' then perform private.fail('not_possible_now'); end if;
  if (select count(*) from public.job_invites i where i.job_id = job) >= 10 then perform private.fail('too_many'); end if;
  if not private.may_do(worker, j) then perform private.fail('worker_not_cleared'); end if;
  insert into public.job_invites (job_id, worker_id) values (job, worker) on conflict do nothing;
  if found then
    perform private.open_thread(job, worker, j.customer_id);
    perform private.tell_invite(job, worker);
  end if;
end $$;

-- A person gives a held job its tier, or turns it away.
create function public.decide_held(job uuid, release boolean, job_tier int default null, job_trade text default null, note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('trust');
  was public.jobs;
  j public.jobs;
begin
  select * into was from public.jobs where id = job for update;
  perform private.not_about_me(me, was.customer_id);
  if release then
    update public.jobs set tier = coalesce(was.tier, job_tier), trade = coalesce(was.trade, job_trade), held_for = null
    where id = job returning * into j;
    if j.tier is null or j.tier > 3 and j.service_id is null or (j.tier = 3 and j.trade is null) then perform private.fail('tier_required'); end if;
    if j.trade is not null and not exists (select 1 from public.license_rules r where r.status = 'approved'
      and r.state = j.in_state and r.trade = j.trade and (r.service_id is null or r.service_id = j.service_id)) then
      perform private.fail('license_rule_required');
    end if;
    perform private.move_job(job, 'release_hold', 'admin', me, note => note);
    perform private.tell_invited(job);
    perform private.tell_nearby(job);
  else
    perform private.move_job(job, 'reject_hold', 'admin', me, note => note);
  end if;
  insert into private.audit_log (actor, action, target, before, after)
  values (me, 'decide_held', 'jobs:' || job, jsonb_build_object('tier', was.tier, 'trade', was.trade, 'held_for', was.held_for),
    jsonb_build_object('release', release, 'tier', job_tier, 'trade', job_trade, 'note', note));
end $$;

-- Offers --------------------------------------------------------------------------------------

create function public.make_offer(new_id uuid, job uuid, price int, job_hours numeric, start timestamptz, minutes int, message text,
  stages jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  j public.jobs;
begin
  if exists (select 1 from public.offers o where o.id = new_id and o.worker_id = me and o.job_id = job and o.price_cents = price
    and o.hours is not distinct from job_hours and o.starts_at = start and o.stages is not distinct from make_offer.stages and o.message = trim(coalesce(make_offer.message, ''))) then return; end if;
  if exists (select 1 from public.offers o where o.id = new_id) then perform private.fail('already_sent'); end if;
  select * into j from public.jobs where id = job for update;
  -- The same answer for a job that is gone and one this worker may not see.
  if j.id is null or not private.may_do(me, j) then perform private.fail('job_gone'); end if;
  if j.state <> 'open' then perform private.fail('job_gone'); end if;
  perform private.require_worker(me);
  if not private.within_limit('offer:' || me, private.setting_int('offers_per_day'), '1 day') then perform private.fail('too_many'); end if;
  if start < greatest(j.earliest, now() - interval '5 minutes') or start > j.latest then perform private.fail('time_not_in_window'); end if;
  if (j.pricing = 'hourly') <> (job_hours is not null) then perform private.fail('bad_price'); end if;
  if stages is null then minutes := coalesce((job_hours * 60)::int, minutes); end if;
  perform private.check_stages(stages, price, start, minutes);
  perform private.keep_it_here(concat_ws(' . ', message, (select string_agg(s ->> 'title', ' . ') from jsonb_array_elements(stages) s)));
  -- A new offer replaces the last one.
  update public.offers o set state = 'withdrawn' where o.job_id = job and o.worker_id = me and o.state = 'sent';
  insert into public.offers (id, job_id, worker_id, price_cents, hours, starts_at, minutes, stages, message)
  values (new_id, job, me, price, job_hours, start, minutes, stages, trim(coalesce(message, '')));
  perform private.open_thread(job, me, j.customer_id);
  perform private.ping(j.customer_id, 'offer', job);
  perform private.notify(j.customer_id, 'jobs', private.job_name(j), private.first_name(me) || ' offered to do it for ' || private.dollars(price) || '.', '/job/' || job,
    'offer:' || job, email => (select count(*) from public.offers o where o.job_id = job) = 1);
end $$;

create function public.withdraw_offer(offer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.offers;
begin
  update public.offers x set state = 'withdrawn' where x.id = offer and x.worker_id = auth.uid() and x.state = 'sent' returning * into o;
  if o.id is null then perform private.fail('not_possible_now'); end if;
  perform private.ping((select customer_id from public.jobs where id = o.job_id), 'offer', o.job_id);
end $$;

create function public.decline_offer(offer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.offers;
begin
  update public.offers x set state = 'declined' from public.jobs j
  where x.id = offer and x.state = 'sent' and j.id = x.job_id and j.customer_id = auth.uid() returning x.* into o;
  if o.id is null then perform private.fail('not_possible_now'); end if;
  perform private.ping(o.worker_id, 'offer', o.job_id);
end $$;

-- seen_total is what the customer's screen showed, fee included. A different total books nothing.
create function public.accept_offer(offer uuid, seen_total int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  o public.offers;
begin
  select x.* into o from public.offers x where x.id = offer;
  perform private.my_job(o.job_id, 'customer');
  select x.* into o from public.offers x where x.id = offer for update;
  if o.state <> 'sent' then perform private.fail('offer_gone'); end if;
  if o.price_cents + private.setting_int('customer_fee_cents') <> seen_total then perform private.fail('price_changed'); end if;
  if o.starts_at < now() - interval '5 minutes' then perform private.fail('offer_time_passed'); end if;
  update public.offers x set state = 'accepted' where x.id = offer;
  perform private.book(o.job_id, 'accept_offer', 'customer', o.worker_id, o.price_cents, o.hours, o.starts_at, o.minutes, o.stages);
end $$;

create function private.recent_drops(worker uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from private.address_views v where v.worker_id = worker and v.dropped_at > now() - interval '30 days'
$$;

create function public.take_job(job uuid, start timestamptz, seen_price int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  j public.jobs;
begin
  select * into j from public.jobs where id = job for update;
  if j.worker_id = me and j.state = 'booked' then return; end if;
  if j.id is null or j.state <> 'open' or not j.first_come or not private.may_do(me, j)
    or not private.can_pay(j.customer_id) then perform private.fail('job_gone'); end if;
  if j.price_cents <> seen_price then perform private.fail('price_changed'); end if;
  if private.recent_drops(me) >= private.setting_int('worker_drop_limit') then perform private.fail('too_many_drops'); end if;
  -- Why the customer cannot pay is not the worker's business.
  begin
    perform private.check_payer(j.customer_id);
  exception when raise_exception then
    perform private.fail('job_gone');
  end;
  perform private.book(job, 'take_open', 'worker', me, j.price_cents, j.hours, start,
    coalesce((j.hours * 60)::int, private.setting_int('default_job_minutes')));
end $$;

-- Books a worker who takes instant bookings, at their listed price.
create function public.book_worker(new_id uuid, worker uuid, service text, details text, answers jsonb, address uuid,
  access_notes text, start timestamptz, job_hours numeric, seen_total int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  w public.worker_profiles;
  s public.worker_services;
  price int;
  mins int;
  j public.jobs;
begin
  select * into w from public.worker_profiles x where x.user_id = worker and x.status = 'active' and x.accepting;
  select * into s from public.worker_services x where x.worker_id = worker and x.service_id = service and x.instant_book;
  if w.user_id is null or s.worker_id is null or worker = me then perform private.fail('worker_unavailable'); end if;
  if (s.pricing = 'hourly') <> (job_hours is not null) then perform private.fail('bad_price'); end if;
  price := case when s.pricing = 'hourly' then round(s.rate_cents * job_hours) else s.rate_cents end;
  mins := coalesce((job_hours * 60)::int, s.minutes);
  if not private.draft_job(private.require_member(), new_id, service, '', details, answers, address, access_notes, start, start, s.pricing, price, job_hours, false,
    md5(jsonb_build_array(worker, service, details, answers, address, access_notes, start, job_hours)::text)) then
    return;
  end if;
  if price + private.setting_int('customer_fee_cents') <> seen_total then perform private.fail('price_changed'); end if;
  select * into j from public.jobs where id = new_id;
  if private.words_tier(private.typed_answers(service, j.answers) || ' . ' || j.details) > greatest(3, j.tier) then perform private.fail('not_allowed'); end if;
  if extensions.st_distance(j.point, w.location) > (w.radius_miles + 3) * 1609.344 then perform private.fail('too_far'); end if;
  if not private.works_then(worker, w.time_zone, start, mins) then perform private.fail('worker_busy'); end if;
  perform private.book(new_id, 'book_direct', 'customer', worker, price, job_hours, start, mins);
end $$;

-- True when the whole stretch falls inside one of the worker's hours, on their clock.
create function private.works_then(worker uuid, zone text, start timestamptz, minutes int) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.worker_hours h, (select start at time zone zone as local) l
    where h.worker_id = worker and h.weekday = extract(dow from l.local)
      and l.local::time >= h.starts and l.local + make_interval(mins => minutes) <= l.local::date + h.ends)
$$;

-- Half-hour starts a worker can still be booked for.
create function public.open_times(worker uuid, minutes int, from_day date, days int default 7) returns setof timestamptz
language sql stable security definer set search_path = '' as $$
  select t.start from public.worker_profiles w
  join public.worker_hours h on h.worker_id = w.user_id
  cross join generate_series(0, least(greatest(days, 1), 14) - 1) n
  cross join lateral generate_series(from_day + n + h.starts, from_day + n + h.ends - make_interval(mins => open_times.minutes), interval '30 minutes') local
  cross join lateral (select local at time zone w.time_zone as start) t
  where w.user_id = open_times.worker and w.status = 'active' and w.accepting and open_times.minutes between 15 and 1440
    and not private.blocked(auth.uid(), w.user_id)
    and extract(dow from from_day + n) = h.weekday and t.start > now() + interval '30 minutes'
    and not exists (select 1 from public.jobs j where j.worker_id = w.user_id and j.state in ('booked', 'en_route', 'in_progress')
      and tstzrange(j.starts_at, j.ends_at) && tstzrange(t.start, t.start + make_interval(mins => open_times.minutes)))
  order by 1 limit 200
$$;

-- Doing the job --------------------------------------------------------------------------------

create function public.head_out(job uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs := private.my_job(job, 'worker');
begin
  if j.starts_at > now() + interval '4 hours' then perform private.fail('too_early'); end if;
  if not private.may_do(j.worker_id, j) then perform private.fail('worker_not_cleared'); end if;
  perform private.require_worker(j.worker_id);
  if not private.payment_ready(job) then perform private.fail('payment_not_ready'); end if;
  perform private.move_job(job, 'head_out', 'worker', j.worker_id);
  perform private.find_door(job);
end $$;

create function public.start_job(job uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs := private.my_job(job, 'worker');
begin
  if j.starts_at > now() + interval '4 hours' then perform private.fail('too_early'); end if;
  if not private.may_do(j.worker_id, j) then perform private.fail('worker_not_cleared'); end if;
  perform private.require_worker(j.worker_id);
  if not private.payment_ready(job) then perform private.fail('payment_not_ready'); end if;
  perform private.check_arrival(job);
  perform private.move_job(job, case j.state when 'en_route' then 'start_arrived' else 'start_booked' end, 'worker', j.worker_id);
end $$;

-- worked is for hourly work that took less time than agreed. The customer then pays for less.
create function public.submit_job(job uuid, note text default null, worked numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs := private.my_job(job, 'worker');
begin
  perform private.check_submit(j, worked);
  perform private.move_job(job, 'submit', 'worker', j.worker_id, note => private.between_them(note));
  -- Finishing early frees the rest of the slot.
  update public.jobs x set ends_at = greatest(x.starts_at + interval '1 minute', least(x.ends_at, now())) where x.id = job;
end $$;

create function public.request_fix(job uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs := private.my_job(job, 'customer');
begin
  if length(trim(coalesce(note, ''))) < 5 then perform private.fail('note_required'); end if;
  if private.blocked(j.customer_id, j.worker_id) then perform private.fail('blocked'); end if;
  update public.jobs x set fixing = true where x.id = job;
  perform private.move_job(job, 'request_fix', 'customer', j.customer_id, note => private.between_them(note, false));
end $$;

create function public.approve_job(job uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs := private.my_job(job, 'customer');
begin
  perform private.move_job(job, 'approve', 'customer', j.customer_id);
end $$;

create function public.dispute_job(job uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  side text;
begin
  select case when x.customer_id = auth.uid() then 'customer' else 'worker' end into side from public.jobs x where x.id = job;
  j := private.my_job(job, side);
  if length(trim(coalesce(note, ''))) < 10 then perform private.fail('note_required'); end if;
  if j.state = 'completed' and j.completed_at < now() - make_interval(hours => private.setting_int('dispute_window_hours')) then
    perform private.fail('window_closed');
  end if;
  if exists (select 1 from public.job_events v where v.job_id = job and v.action = 'resolve_complete') then perform private.fail('already_decided'); end if;
  perform private.move_job(job, 'dispute_' || j.state, side, auth.uid(), note => private.without_contacts(note));
end $$;

-- A posted job goes back to other people if there is still time.
create function private.drop_worker(j public.jobs, actor text, me uuid, reason text, note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Someone booked by name is not swapped for a stranger, unless the customer's plan says others may step in.
  if j.latest < now() or (j.booked_by = 'direct' and not coalesce((select p.backup from public.plans p where p.id = j.plan_id and p.state = 'on'), false)) then
    perform private.move_job(j.id, 'cancel_' || j.state, actor, me, reason, note);
  else
    perform private.move_job(j.id, 'reopen_' || j.state, actor, me, reason, note);
    update public.jobs set worker_id = null, starts_at = null, ends_at = null, booked_at = null, booked_by = null,
      fee_cents = case when first_come then fee_cents else 0 end, commission_bps = null, price_cents = asked_cents, hours = asked_hours
    where id = j.id;
    perform private.ping(j.worker_id, 'job', j.id);
    perform private.tell_nearby(j.id);
  end if;
end $$;

-- Either side ends the arrangement. What happens next depends on who, when, and how it was booked.
create function public.cancel_job(job uuid, reason text, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  me uuid := auth.uid();
  side text;
begin
  select case when x.customer_id = me then 'customer' else 'worker' end into side from public.jobs x where x.id = job;
  j := private.my_job(job, side);
  if reason is null or reason = 'stalled' then perform private.fail('reason_required'); end if;
  note := private.between_them(note, false);
  if side = 'customer' and j.state in ('draft', 'held', 'open') then
    perform private.move_job(job, case j.state when 'draft' then 'discard' when 'held' then 'withdraw_held' else 'withdraw' end,
      'customer', me, reason, note);
    return;
  end if;
  if j.state not in ('booked', 'en_route') then perform private.fail('not_possible_now'); end if;
  -- A worker who never set out cannot say the customer was not there. That is dropping the job.
  if reason = 'no_show' and side = 'worker' and j.state <> 'en_route' then perform private.fail('head_out_first'); end if;
  if reason = 'no_show' and now() < greatest(j.starts_at, case side when 'worker' then j.state_since end)
    + make_interval(mins => private.setting_int('no_show_minutes')) then
    perform private.fail('too_early');
  end if;
  if side = 'customer' or reason = 'no_show' then
    perform private.move_job(job, 'cancel_' || j.state, side, me, reason, note);
    if side = 'worker' and (select count(*) from public.job_events e where e.actor_id = me and e.worker_id = me and e.reason = 'no_show'
      and e.at > now() - interval '30 days') >= private.setting_int('worker_drop_limit') then
      insert into private.concerns (kind, member_id, job_id, detail)
      values ('no_show_claims', me, job, 'Several customers reported as not there in 30 days');
    end if;
    return;
  end if;
  -- Leaving because the customer's card failed is not a dropped job.
  update private.address_views v set dropped_at = now()
  where v.job_id = job and v.worker_id = me and not private.payment_failed(job);
  if found and private.recent_drops(me) >= private.setting_int('worker_drop_limit') then
    insert into private.concerns (kind, member_id, job_id, detail)
    values ('address_drops', me, job, private.recent_drops(me) || ' jobs dropped in 30 days after seeing the address');
  end if;
  perform private.drop_worker(j, 'worker', me, reason, note);
end $$;

-- Ends everything the two have not started yet. Work under way stays, so it can be finished, approved, or reported.
create function public.block_member(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  planned uuid;
begin
  if me is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  -- Plans first, as when a plan books: two callers then never wait on each other.
  perform private.part_plans(me, member);
  perform private.lock_pair(me, member);
  insert into public.blocks (blocker_id, blocked_id) values (me, member) on conflict do nothing;
  for planned in select j.id from public.jobs j where j.state in ('booked', 'en_route')
    and ((j.customer_id = me and j.worker_id = member) or (j.customer_id = member and j.worker_id = me)) loop
    perform public.cancel_job(planned, 'other');
  end loop;
  update public.offers o set state = 'lapsed' from public.jobs j where j.id = o.job_id and o.state = 'sent'
    and ((j.customer_id = me and o.worker_id = member) or (j.customer_id = member and o.worker_id = me));
  delete from public.job_invites i using public.jobs j where j.id = i.job_id and j.state in ('draft', 'held', 'open')
    and ((j.customer_id = me and i.worker_id = member) or (j.customer_id = member and i.worker_id = me));
end $$;

-- The exact address, for the booked worker, from booking until shortly after the job ends.
create function public.job_address(job uuid) returns table (line1 text, line2 text, city text, state text, zip text, access_notes text, shows_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  opens timestamptz;
begin
  select * into j from public.jobs x where x.id = job and x.worker_id = auth.uid();
  if j.id is null or not (j.state in ('booked', 'en_route', 'in_progress', 'submitted', 'disputed')
    or (j.state = 'completed' and j.completed_at > now() - make_interval(hours => private.setting_int('dispute_window_hours'))))
    or (j.state <> 'in_progress' and private.blocked(j.customer_id, j.worker_id)) then
    raise exception 'not_your_job' using errcode = '42501';
  end if;
  opens := case when j.booked_by = 'take' then j.starts_at - make_interval(hours => private.setting_int('address_reveal_hours')) end;
  if opens > now() then
    return query select null::text, null::text, j.city, j.in_state::text, j.zip::text, null::text, opens;
    return;
  end if;
  insert into private.address_views (job_id, worker_id) values (job, j.worker_id) on conflict do nothing;
  return query select a.line1, a.line2, j.city, j.in_state::text, j.zip::text, a.access_notes, null::timestamptz
    from public.job_addresses a where a.job_id = job;
end $$;

-- Chat ----------------------------------------------------------------------------------------

-- Returns 'sent', or 'refused' for a threat or a sexual demand, which nobody but staff sees.
create function public.send_message(new_id uuid, job uuid, worker uuid, body text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  said text := private.without_contacts(trim(body));
  about text := private.message_about(trim(body));
  t public.threads;
  j public.jobs;
begin
  if exists (select 1 from public.messages m where m.id = new_id and m.sender_id = me) then return 'sent'; end if;
  select * into t from public.threads x where x.job_id = job and x.worker_id = worker and me in (x.customer_id, x.worker_id);
  if t.job_id is null then raise exception 'not_your_job' using errcode = '42501'; end if;
  select * into j from public.jobs where id = job;
  if private.blocked(t.customer_id, t.worker_id) or not (
    -- Before booking, while this worker is asked or has offered. Afterwards, only the booked worker.
    (j.state = 'open' and (exists (select 1 from public.offers o where o.job_id = job and o.worker_id = worker and o.state = 'sent')
      or exists (select 1 from public.job_invites i where i.job_id = job and i.worker_id = worker)))
    or (j.worker_id = worker and (j.state in ('booked', 'en_route', 'in_progress', 'submitted', 'disputed')
      or j.state_since > now() - make_interval(hours => private.setting_int('dispute_window_hours'))))) then
    perform private.fail('chat_closed');
  end if;
  if not private.within_limit('message:' || me, private.setting_int('messages_per_hour'), '1 hour') then perform private.fail('too_many'); end if;
  if about = 'abuse' then
    insert into private.concerns (kind, member_id, job_id, detail, urgent) values ('abusive_message', me, job, left(trim(body), 500), true);
    return 'refused';
  end if;
  if said is distinct from trim(body) then about := coalesce(about, 'contact'); end if;
  insert into public.messages (id, job_id, worker_id, sender_id, body, flag) values (new_id, job, worker, me, said, about);
  if about is not null then perform private.count_flagged(me, job); end if;
  update public.threads x set last_at = clock_timestamp(), last_body = left(said, 120), last_from = me,
    customer_read_at = case when me = x.customer_id then clock_timestamp() else x.customer_read_at end,
    worker_read_at = case when me = x.worker_id then clock_timestamp() else x.worker_read_at end
  where x.job_id = job and x.worker_id = worker;
  perform private.ping(t.customer_id, 'message', job);
  perform private.ping(t.worker_id, 'message', job);
  -- The words stay in the app. A lock screen is read by whoever is near it.
  perform private.notify(case when me = t.customer_id then t.worker_id else t.customer_id end, 'messages', private.first_name(me) || ' sent you a message',
    'About ' || lower(left(private.job_name(j), 1)) || substr(private.job_name(j), 2), '/chat/' || job || '/' || worker, 'chat:' || job || ':' || worker, kept => false);
  return 'sent';
end $$;

create function public.read_thread(job uuid, worker uuid) returns void
language sql security definer set search_path = '' as $$
  update public.threads x set
    customer_read_at = case when auth.uid() = x.customer_id then clock_timestamp() else x.customer_read_at end,
    worker_read_at = case when auth.uid() = x.worker_id then clock_timestamp() else x.worker_read_at end
  where x.job_id = job and x.worker_id = worker and auth.uid() in (x.customer_id, x.worker_id)
$$;

-- Reviews -------------------------------------------------------------------------------------

create function public.leave_review(job uuid, stars int, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  j public.jobs;
  said text := private.without_contacts(trim(coalesce(leave_review.body, '')));
  holds boolean := private.message_about(said) = 'abuse';
begin
  select * into j from public.jobs x where x.id = job and me in (x.customer_id, x.worker_id) for update;
  if j.id is null then raise exception 'not_your_job' using errcode = '42501'; end if;
  if j.state <> 'completed' then perform private.fail('not_possible_now'); end if;
  if j.completed_at < now() - make_interval(days => private.setting_int('review_reveal_days')) then perform private.fail('window_closed'); end if;
  insert into public.reviews (job_id, author_id, subject_id, of_worker, stars, body)
  values (job, me, case when me = j.customer_id then j.worker_id else j.customer_id end, me = j.customer_id, leave_review.stars, case when holds then '' else said end);
  -- It may be a threat, or a true account of one. The stars count at once, and a person reads the words.
  if holds then
    insert into private.held_reviews values (job, me, said);
    insert into private.concerns (kind, member_id, job_id, item, detail) values ('review_words', me, job, me, said);
  end if;
  if (select count(*) from public.reviews r where r.job_id = job) = 2 then
    update public.reviews r set shown_at = now() where r.job_id = job and r.shown_at is null;
    perform private.notify(who, 'jobs', private.job_name(j), 'Both reviews are in. See what they said.', '/job/' || job) from unnest(array[j.customer_id, j.worker_id]) who where who <> me;
  end if;
  perform private.ping(case when me = j.customer_id then j.worker_id else j.customer_id end, 'review', job);
exception when unique_violation then
  perform private.fail('already_reviewed');
end $$;

-- The caller's own review of a job, and the other side's once both show.
create function public.job_reviews(job uuid) returns table (mine boolean, stars int, body text)
language sql stable security definer set search_path = '' as $$
  select r.author_id = auth.uid(), r.stars::int, r.body from public.reviews r
  where r.job_id = job and (r.author_id = auth.uid() or (r.subject_id = auth.uid() and r.shown_at is not null))
$$;

-- Finding each other --------------------------------------------------------------------------

-- Every shown review, added up as it appears or goes, so a busy search never has to.
create table private.standings (
  member_id uuid not null,
  of_worker boolean not null,
  stars int not null,
  reviews int not null,
  primary key (member_id, of_worker)
);
alter table private.standings enable row level security;
create function private.count_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.shown_at is not null then
    update private.standings s set stars = s.stars - old.stars, reviews = s.reviews - 1 where s.member_id = old.subject_id and s.of_worker = old.of_worker;
  end if;
  if tg_op <> 'DELETE' and new.shown_at is not null then
    insert into private.standings as s values (new.subject_id, new.of_worker, new.stars, 1)
    on conflict on constraint standings_pkey do update set stars = s.stars + excluded.stars, reviews = s.reviews + 1;
  end if;
  return null;
end $$;
create trigger count_review after insert or delete or update of stars, shown_at, subject_id, of_worker on public.reviews
  for each row execute function private.count_review();

create function private.rating(member uuid, as_worker boolean, out stars numeric, out reviews int)
language sql stable security definer set search_path = '' as $$
  select round(sum(s.stars)::numeric / nullif(sum(s.reviews), 0), 1), coalesce(sum(s.reviews), 0)::int from private.standings s
  where s.member_id = member and s.of_worker = as_worker
$$;

-- People near a ZIP code who can take work there. Pro membership plays no part in the order.
-- It gives only what a worker's public page shows, and a distance in steps from a blurred spot.
create function private.find_workers(near_zip text, service text, named text, max_results int)
returns table (worker_id uuid, name text, about text, miles int, stars numeric, reviews int, jobs_done int, does text[],
  pricing text, rate_cents int, instant_book boolean)
language sql stable security definer set search_path = '' as $$
  with place as (select p.states, p.point from private.zip_place(near_zip) p),
  -- Who comes first is settled before anything is looked up about them.
  first as (
    select w.user_id, w.about, private.miles(w.location, place.point) as miles, r.stars, r.reviews, s.pricing, s.rate_cents, s.instant_book
    from place
    join public.worker_profiles w on w.status = 'active' and w.accepting
      and extensions.st_dwithin(w.location, place.point, 170000)
      and extensions.st_dwithin(w.location, place.point, (w.radius_miles + 3) * 1609.344)
    left join public.worker_services s on s.worker_id = w.user_id and s.service_id = find_workers.service
    left join lateral (select x.stars, x.reviews from private.standings x where x.member_id = w.user_id and x.of_worker offset 0) k on true
    cross join lateral (select round(k.stars::numeric / nullif(k.reviews, 0), 1) as stars, coalesce(k.reviews, 0) as reviews) r
    where (find_workers.service is null or (s.service_id is not null and private.qualified_until(w.user_id, s.service_id, place.states[1], near_zip) is not null))
      and (named is null or (length(trim(named)) >= 2 and exists (select 1 from public.profiles n where n.user_id = w.user_id
        and n.display_name ilike '%' || replace(replace(replace(trim(named), '\', '\\'), '%', '\%'), '_', '\_') || '%')))
      and exists (select 1 from public.worker_services x where x.worker_id = w.user_id and x.qualified_until > now())
      and not coalesce(private.blocked(auth.uid(), w.user_id), false)
      and w.user_id is distinct from auth.uid()
    order by greatest(5, private.miles(w.location, place.point)), coalesce(r.stars, 4) desc, private.miles(w.location, place.point), w.user_id
    limit least(greatest(max_results, 1), 50)
  )
  select f.user_id, n.display_name, f.about, f.miles, f.stars, f.reviews,
    (select count(*)::int from public.jobs j where j.worker_id = f.user_id and j.state = 'completed'),
    array(select v.name from public.worker_services x join public.services v on v.id = x.service_id
      where x.worker_id = f.user_id and x.qualified_until > now() order by v.name limit 3),
    f.pricing, f.rate_cents, coalesce(f.instant_book, false)
  from first f join public.profiles n on n.user_id = f.user_id
  order by greatest(5, f.miles), coalesce(f.stars, 4) desc, f.miles, f.user_id
$$;

-- A worker's public page. Nothing for someone who is not taking work, or where either side blocked the other.
create function private.worker_page(worker uuid, near_zip text)
returns table (name text, about text, miles int, stars numeric, reviews int, jobs_done int, id_checked boolean, background_checked boolean, accepting boolean)
language sql stable security definer set search_path = '' as $$
  select n.display_name, w.about, private.miles(w.location, (select p.point from private.zip_place(near_zip) p)), r.stars, r.reviews,
    (select count(*)::int from public.jobs j where j.worker_id = w.user_id and j.state = 'completed'),
    c.identity, c.identity and c.background, c.identity and w.accepting
  from public.worker_profiles w
  join public.profiles n on n.user_id = w.user_id
  cross join lateral private.rating(w.user_id, true) r
  cross join lateral (select coalesce(bool_or(v.kind = 'identity'), false) as identity, coalesce(bool_or(v.kind = 'background'), false) as background
    from public.verifications v where v.user_id = w.user_id and v.status = 'passed' and (v.expires_at is null or v.expires_at > now())) c
  where w.user_id = worker and w.status = 'active' and not coalesce(private.blocked(auth.uid(), w.user_id), false)
$$;

-- Open to signed-out visitors on purpose, but not without end: asking from many ZIP codes is how someone would try to work out where a worker lives.
create function private.count_look() returns void
language plpgsql security definer set search_path = '' as $$
declare
  sent jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  -- Cloudflare stands in front of the hosted backend and sets the first one itself. The other can hold what the caller made up.
  network text := coalesce(sent ->> 'cf-connecting-ip', trim(split_part(sent ->> 'x-forwarded-for', ',', 1)));
begin
  -- One home gets a whole block of the newer addresses, so the block counts as one.
  if network like '%:%' and pg_input_is_valid(network, 'inet') then network := network(set_masklen(network::inet, 64))::text; end if;
  if not private.within_limit('looks:' || coalesce(auth.uid()::text, private.scrambled(coalesce(network, 'none'))), private.setting_int('lookups_per_hour'), '1 hour') then
    perform private.fail('too_many');
  end if;
end $$;
create function public.find_workers(near_zip text, service text default null, named text default null, max_results int default 20)
returns table (worker_id uuid, name text, about text, miles int, stars numeric, reviews int, jobs_done int, does text[],
  pricing text, rate_cents int, instant_book boolean)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.count_look();
  return query select * from private.find_workers(near_zip, find_workers.service, named, max_results);
end $$;
create function public.worker_page(worker uuid, near_zip text default null)
returns table (name text, about text, miles int, stars numeric, reviews int, jobs_done int, id_checked boolean, background_checked boolean, accepting boolean)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.count_look();
  return query select * from private.worker_page(worker, near_zip);
end $$;

-- The states a ZIP code reaches into, so nobody has to pick one from a list of fifty.
create function public.zip_states(zip text) returns text[]
language sql stable security definer set search_path = '' as $$
  select p.states from private.zip_place(zip) p
$$;

-- The clock at a ZIP code, so times mean the same to everyone wherever their phone is.
create function public.zip_zone(zip text) returns text
language sql stable security definer set search_path = '' as $$
  select p.time_zone from private.zip_place(zip) p
$$;

-- The category someone is asking for when we know the work but do not offer it anywhere yet, and nothing on offer fits the words.
create function public.not_offered_yet(query text) returns text
language sql stable security definer set search_path = '' as $$
  with fits as (
    select c.name, ts_rank(s.words, plainto_tsquery('pg_catalog.english', query)) as rank,
      s.enabled and c.enabled
      and (exists (select 1 from public.feature_flags f where f.key = s.category_id and f.enabled)
        or (s.tier < 4 and not exists (select 1 from public.feature_flags f where f.key = s.category_id and f.state is null)))
      and (s.gate is null or exists (select 1 from public.feature_flags f where f.key = s.gate and f.enabled)) as offered
    from public.services s join public.categories c on c.id = s.category_id
    where length(trim(query)) between 3 and 100 and s.words @@ plainto_tsquery('pg_catalog.english', query)
  )
  select name from fits where not exists (select 1 from fits where offered) order by rank desc, name limit 1
$$;

-- What a worker sees of a job before it is theirs: no address, no ZIP code, no last word on who it is for.
create function private.briefs(viewer uuid, ids uuid[])
returns table (id uuid, title text, details text, answers jsonb, service_id text, category text, tier smallint, pricing text, price_cents int,
  hours numeric, earliest timestamptz, latest timestamptz, city text, miles int, first_come boolean, invited boolean,
  customer_name text, customer_stars numeric, customer_reviews int, photos int, my_offer uuid, created_at timestamptz, time_zone text, asap boolean)
language sql stable security definer set search_path = '' as $$
  select j.id, j.title, j.details, j.answers, j.service_id, c.name, j.tier, j.pricing, j.price_cents, j.hours, j.earliest, j.latest, j.city,
    private.miles(j.point, w.location), j.first_come,
    exists (select 1 from public.job_invites i where i.job_id = j.id and i.worker_id = viewer),
    split_part(trim(p.display_name), ' ', 1), r.stars, r.reviews,
    (select count(*)::int from public.job_photos f where f.job_id = j.id and f.kind = 'job' and f.ready),
    (select o.id from public.offers o where o.job_id = j.id and o.worker_id = viewer and o.state = 'sent'), j.created_at, j.time_zone, j.asap
  from public.jobs j
  join public.worker_profiles w on w.user_id = viewer
  join public.profiles p on p.user_id = j.customer_id
  left join public.services s on s.id = j.service_id
  left join public.categories c on c.id = s.category_id
  cross join lateral private.rating(j.customer_id, false) r
  where j.id = any (ids) and j.state = 'open' and private.may_do(viewer, j)
$$;

create function public.job_brief(job uuid)
returns table (id uuid, title text, details text, answers jsonb, service_id text, category text, tier smallint, pricing text, price_cents int,
  hours numeric, earliest timestamptz, latest timestamptz, city text, miles int, first_come boolean, invited boolean,
  customer_name text, customer_stars numeric, customer_reviews int, photos int, my_offer uuid, created_at timestamptz, time_zone text, asap boolean)
language sql stable security definer set search_path = '' as $$
  select * from private.briefs(auth.uid(), array[job])
$$;

-- Open jobs within reach that this worker offers, was asked to do, or is cleared for as "Something else".
create function public.nearby_jobs(max_results int default 50)
returns table (id uuid, title text, details text, answers jsonb, service_id text, category text, tier smallint, pricing text, price_cents int,
  hours numeric, earliest timestamptz, latest timestamptz, city text, miles int, first_come boolean, invited boolean,
  customer_name text, customer_stars numeric, customer_reviews int, photos int, my_offer uuid, created_at timestamptz, time_zone text, asap boolean)
language sql stable security definer set search_path = '' as $$
  with close_by as materialized (
    select j.id, true as invited, j.asap, j.latest, j.tier, j.trade, j.service_id, j.in_state from public.job_invites i join public.jobs j on j.id = i.job_id
    where i.worker_id = auth.uid() and j.state = 'open' and j.latest > now()
    union all
    select j.id, false, j.asap, j.latest, j.tier, j.trade, j.service_id, j.in_state from public.worker_profiles w join public.jobs j on j.state = 'open' and j.latest > now() and j.customer_id <> w.user_id
      and extensions.st_dwithin(j.point, w.location, 170000) and extensions.st_dwithin(j.point, w.location, (w.radius_miles + 3) * 1609.344)
    where w.user_id = auth.uid()
      and (j.service_id is null or exists (select 1 from public.worker_services s where s.worker_id = w.user_id and s.service_id = j.service_id))
  ), cleared as (
    -- Worked out once for each kind of work, and before the list is cut, or jobs they can't take would push out the ones they can.
    select k.*, private.cleared_until(auth.uid(), k.tier, k.trade, k.service_id, k.in_state) as until
    from (select distinct tier, trade, service_id, in_state from close_by) k
  )
  -- Those that asked for them, then those needed now, then the soonest. A few to spare, for a blocked customer or a switched-off service.
  select b.* from private.briefs(auth.uid(), array(select c.id from close_by c join cleared k
      on k.tier is not distinct from c.tier and k.trade is not distinct from c.trade and k.service_id is not distinct from c.service_id and k.in_state = c.in_state
    where k.until > c.latest
    order by c.invited desc, c.asap desc, c.latest, c.id limit 150)) b
  order by b.invited desc, b.asap desc, b.latest, b.id
  limit least(greatest(max_results, 1), 100)
$$;

-- Names of the people on the other side of the caller's jobs and offers, who may not have a public page.
-- A worker gets a customer's first name until they are booked.
create function public.names(members uuid[]) returns table (user_id uuid, name text, stars numeric, reviews int)
language sql stable security definer set search_path = '' as $$
  select p.user_id, case when exists (select 1 from public.threads t where t.customer_id = auth.uid() and t.worker_id = p.user_id)
      or exists (select 1 from public.jobs j where j.worker_id = auth.uid() and j.customer_id = p.user_id)
    then p.display_name else split_part(trim(p.display_name), ' ', 1) end, r.stars, r.reviews
  from public.profiles p
  cross join lateral private.rating(p.user_id, exists (select 1 from public.threads t where t.worker_id = p.user_id and t.customer_id = auth.uid())) r
  where p.user_id = any (members[1:100]) and exists (select 1 from public.threads t
    where (t.customer_id = auth.uid() and t.worker_id = p.user_id) or (t.worker_id = auth.uid() and t.customer_id = p.user_id))
$$;

-- Photos --------------------------------------------------------------------------------------

create function private.sees_photos(job uuid, kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jobs j where j.id = job and (auth.uid() = j.customer_id
    -- A worker's look at someone's home ends with the job.
    or (auth.uid() = j.worker_id and (j.state in ('booked', 'en_route', 'in_progress', 'submitted', 'disputed')
      or j.state_since > now() - make_interval(hours => private.setting_int('dispute_window_hours'))))
    or (kind = 'job' and j.state = 'open' and private.may_do(auth.uid(), j))))
$$;
grant execute on function private.sees_photos to authenticated;
create policy "people on the job see its photos" on public.job_photos for select to authenticated
  using (added_by = (select auth.uid()) or (ready and private.sees_photos(job_id, kind)));
grant select on public.job_photos to authenticated, service_role;

-- Reserves a photo. The "photo" function calls it as the member, then stores the cleaned copy.
create function public.add_photo(new_id uuid, job uuid, kind text, is_video boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  j public.jobs;
begin
  select * into j from public.jobs where id = job for update;
  if not coalesce(case when kind = 'job' then j.customer_id = me and j.state in ('held', 'open', 'booked')
    else j.worker_id = me and j.state in ('en_route', 'in_progress', 'submitted') end, false) then
    raise exception 'not_your_job' using errcode = '42501';
  end if;
  -- Every try is counted, because every one is looked at, and that costs money.
  if not private.within_limit('photo:' || me, private.setting_int('photos_per_day'), '1 day') then perform private.fail('too_many'); end if;
  if exists (select 1 from public.job_photos p where p.id = new_id) then
    -- The same picture sent again. Once a person has to judge it, it cannot be swapped for another.
    if exists (select 1 from public.job_photos p where p.id = new_id and p.added_by = me and p.job_id = job and p.kind = add_photo.kind
      and p.video = is_video and not p.ready and not p.held) then return; end if;
    perform private.fail('already_added');
  end if;
  if (select count(*) from public.job_photos p where p.job_id = job and p.kind = add_photo.kind) >= 10 then
    perform private.fail('too_many');
  end if;
  if is_video and (select count(*) from public.job_photos p where p.job_id = job and p.kind = add_photo.kind and p.video) >= 2 then
    perform private.fail('too_many_videos');
  end if;
  insert into public.job_photos (id, job_id, added_by, kind, video) values (new_id, job, me, kind, is_video);
end $$;

-- why is what the picture check noticed. The picture then waits for a person, and the answer is true.
-- The check sees a video only through a few stills that the phone sends, and a changed app could send others.
-- So a person looks at videos from anyone who has not finished a job here yet.
-- One try at a time may store a picture, or a second one could swap the file after the first was checked. A try that died lets go after five minutes.
create function public.claim_photo(photo uuid) returns uuid
language sql security definer set search_path = '' as $$
  update public.job_photos x set claim = gen_random_uuid(), claimed_at = now()
  where x.id = photo and not x.ready and not x.held and (x.claimed_at is null or x.claimed_at < now() - interval '5 minutes') returning x.claim
$$;
create function public.finish_photo(photo uuid, claim uuid, why text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare p public.job_photos;
begin
  select * into p from public.job_photos x where x.id = photo;
  if p.video and why is null and not exists (
    select 1 from public.jobs j where j.state = 'completed' and p.added_by in (j.customer_id, j.worker_id)) then
    why := 'A video from someone who has not finished a job yet';
  end if;
  update public.job_photos x set ready = why is null, held = why is not null where x.id = photo and x.claim = finish_photo.claim and not x.ready and not x.held returning * into p;
  if p.id is null then perform private.fail('already_added'); end if;
  if why is not null then
    insert into private.concerns (kind, member_id, job_id, item, detail) values ('photo_check', p.added_by, p.job_id, p.id, left(why, 200));
  end if;
  perform private.ping(j.customer_id, 'photo', j.id), private.ping(j.worker_id, 'photo', j.id) from public.jobs j where j.id = p.job_id;
  return why is not null;
end $$;
grant execute on function public.claim_photo, public.finish_photo to service_role;

-- Private. Only the server writes here, and a link needs the same permission as the row.
-- A file is named by the row's ID. A video's picture has "-still" after it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 52428800, '{image/jpeg,video/mp4}');
create policy "people on the job open its photos" on storage.objects for select to authenticated
  using (bucket_id = 'job-photos' and exists (select 1 from public.job_photos p where p.id::text = left(name, 36) and (p.ready or p.held)));

-- Time passing --------------------------------------------------------------------------------

create function private.advance_jobs() returns void
language plpgsql security definer set search_path = '' as $$
declare
  j record;
  release interval := make_interval(hours => private.setting_int('auto_release_hours'));
  stalled interval := make_interval(hours => private.setting_int('stalled_job_hours'));
begin
  for j in
    select x.id, x.state from public.jobs x
    where (x.state in ('open', 'held') and x.latest < now())
      or (x.state = 'submitted' and x.submitted_at < now() - release)
      or (x.state in ('booked', 'en_route', 'in_progress') and x.ends_at < now() - stalled
        and x.state_since < now() - stalled)
    order by x.state_since limit 500 for update skip locked
  loop
    -- One bad job must not stop the rest.
    begin
      perform private.move_job(j.id, case j.state when 'open' then 'expire' when 'held' then 'reject_hold'
        when 'submitted' then 'auto_release' when 'in_progress' then 'dispute_in_progress' else 'cancel_' || j.state end,
        'system', null, case when j.state in ('booked', 'en_route', 'in_progress') then 'stalled' end);
    exception when others then
      raise warning 'job % did not advance: %', j.id, sqlerrm;
    end;
  end loop;
  update public.reviews set shown_at = now()
  where shown_at is null and written_at < now() - make_interval(days => private.setting_int('review_reveal_days'));
end $$;
select cron.schedule('advance-jobs', '*/5 * * * *', 'select private.advance_jobs()');

grant execute on function public.post_job, public.invite_worker, public.decide_held, public.make_offer, public.withdraw_offer,
  public.decline_offer, public.accept_offer, public.take_job, public.book_worker, public.open_times, public.head_out,
  public.start_job, public.submit_job, public.request_fix, public.approve_job, public.dispute_job, public.cancel_job,
  public.job_address, public.send_message, public.read_thread, public.leave_review, public.job_brief, public.nearby_jobs,
  public.names, public.add_photo, public.block_member, public.job_reviews to authenticated;
grant execute on function public.find_workers, public.worker_page, public.zip_states, public.zip_zone, public.not_offered_yet to anon, authenticated;
