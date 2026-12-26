-- Telling people what happened: a list in the app, and a notification on their phones.

insert into public.settings (key, value, about, shown) values
  ('quiet_from', '21', 'The hour in the evening after which job alerts wait. 21 is 9 PM.', false),
  ('quiet_to', '8', 'The hour in the morning when job alerts start again.', false),
  ('nearby_alerts_per_day', '10', 'Alerts about new jobs one worker can get in a day.', false),
  ('nearby_alert_people', '100', 'Workers alerted about one new job, nearest first.', false),
  ('notice_days', '60', 'Days a notice stays in someone''s list.', false);

-- Where to reach a phone. A token only works while the sign-in that brought it is good, so signing out everywhere ends them all.
create table private.push_tokens (
  token text primary key check (length(token) between 10 and 300),
  user_id uuid not null references auth.users on delete cascade,
  session_id uuid,
  platform text not null check (platform in ('ios', 'android')),
  seen_at timestamptz not null default now()
);
create index on private.push_tokens (user_id);
alter table private.push_tokens enable row level security;

-- What Expo gave us for each notification, so it can be asked later whether it arrived.
create table private.push_tickets (
  id text primary key,
  token text not null,
  at timestamptz not null default now()
);
create index on private.push_tickets (at);
alter table private.push_tickets enable row level security;

create table public.notice_prefs (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  jobs boolean not null default true,
  messages boolean not null default true,
  nearby boolean not null default true
);
alter table public.notice_prefs enable row level security;
create policy "members read their choices" on public.notice_prefs for select to authenticated using (user_id = (select auth.uid()));
create policy "members make their choices" on public.notice_prefs for insert to authenticated with check (user_id = (select auth.uid()));
create policy "members change their choices" on public.notice_prefs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert (jobs, messages, nearby), update (jobs, messages, nearby) on public.notice_prefs to authenticated;

create table public.notices (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now(),
  title text not null,
  body text not null,
  -- A screen in the app.
  link text not null check (link ~ '^/'),
  -- Someone it names, so it goes when they delete their account.
  about uuid,
  read_at timestamptz
);
create index on public.notices (user_id, at desc);
create index on public.notices (link);
create index on public.notices (about);
alter table public.notices enable row level security;
create policy "members read their notices" on public.notices for select to authenticated using (user_id = (select auth.uid()));
grant select (id, user_id, at, title, body, link, read_at) on public.notices to authenticated;

create function public.save_push_token(push_token text, platform text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  insert into private.push_tokens (token, user_id, session_id, platform) values (push_token, me, (auth.jwt() ->> 'session_id')::uuid, save_push_token.platform)
  on conflict (token) do update set user_id = excluded.user_id, session_id = excluded.session_id, seen_at = now();
  delete from private.push_tokens t where t.user_id = me and t.token not in (
    select x.token from private.push_tokens x where x.user_id = me order by x.seen_at desc limit 10);
end $$;
create function public.read_notices() returns void
language sql security definer set search_path = '' as $$
  update public.notices n set read_at = now() where n.user_id = auth.uid() and n.read_at is null
$$;

create function private.dollars(cents bigint) returns text
language sql immutable set search_path = '' as $$
  select '$' || trim(to_char(cents / 100, 'FM999,999,990')) || case when cents % 100 = 0 then '' else '.' || lpad((cents % 100)::text, 2, '0') end
$$;
-- Tue, Jan 6 at 9 AM, on the clock at the address.
create function private.when_words(at timestamptz, zone text) returns text
language sql immutable set search_path = '' as $$
  select to_char(at at time zone zone, 'Dy, Mon FMDD') || ' at ' || replace(to_char(at at time zone zone, 'FMHH12:MI AM'), ':00', '')
$$;

-- Tells someone something. It says who and which kind of job, never an address or what a message said, because a lock screen is not private.
--   replaces: a newer notice with the same name takes the place of the last one on the phone.
--   pressing: matters in the next few minutes.
--   email: sent instead when none of their phones can be reached.
--   kept: false for what the app already shows elsewhere.
create function private.notify(member uuid, topic text, title text, body text, link text, replaces text default null, pressing boolean default false,
  email boolean default false, kept boolean default true, about uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  wanted boolean;
  reached boolean := false;
begin
  if member is null or not exists (select 1 from public.accounts a where a.user_id = member and a.status <> 'erased') then return; end if;
  if kept then
    insert into public.notices (user_id, title, body, link, about) values (member, notify.title, notify.body, notify.link, notify.about);
    perform private.ping(member, 'notice', null);
  end if;
  select case topic when 'jobs' then p.jobs when 'messages' then p.messages when 'nearby' then p.nearby end into wanted from public.notice_prefs p where p.user_id = member;
  if coalesce(wanted, true) then
    insert into private.outbox (channel, recipient, subject, body, link, replaces, matters, expires_at)
    select 'push', t.token, notify.title, notify.body, notify.link, notify.replaces, email, now() + case when pressing then interval '1 hour' else interval '12 hours' end
    from private.push_tokens t where t.user_id = member and exists (select 1 from auth.sessions s where s.id = t.session_id);
    reached := found;
  end if;
  -- Turning notifications off does not mean missing that someone is booked.
  if email and not reached then perform private.mail(member, notify.title, notify.body || E'\n\nOpen the app to see it.'); end if;
end $$;

-- Only our own words for the work. What someone typed as a title could hold their address.
create function private.job_name(j public.jobs) returns text
language sql stable set search_path = '' as $$ select case when j.service_id is null then 'Your job' else j.title end $$;

create function private.tell_invite(job uuid, worker uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  select * into j from public.jobs x where x.id = job;
  perform private.ping(worker, 'invite', job);
  perform private.notify(worker, 'jobs', private.job_name(j), private.first_name(j.customer_id) || ' asked for you' || case when j.asap then ', as soon as you can.' else '.' end,
    '/job/' || job, pressing => j.asap, email => true);
end $$;

-- What each side hears when a job moves. Nobody is told about what they just did themselves.
create function private.tell_move(j public.jobs, act text, actor text, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  link text := '/job/' || j.id;
  c text := private.first_name(j.customer_id);
  w text := private.first_name(j.worker_id);
  slot text := private.when_words(j.starts_at, j.time_zone);
  to_customer text;
  to_worker text;
  now_matters boolean := false;
  mails boolean := false;
begin
  case act
    when 'release_hold' then to_customer := 'We checked it, and people nearby can see it now.';
    when 'reject_hold' then
      to_customer := case when actor = 'system' then 'Its time passed before we finished checking it. Post it again with a later time.' else 'We can''t post this one. Open it to see why.' end;
      mails := true;
    when 'expire' then to_customer := 'Nobody took it in time. Post it again with another day or price.'; mails := true;
    when 'withdraw' then
      if actor = 'admin' then to_customer := 'We took this down.'; mails := true;
      elsif reason = 'weather' then to_customer := 'The forecast changed, so we took this visit down.'; end if;
    when 'book_direct' then
      to_worker := c || ' booked you for ' || slot || '.';
      -- A weather plan tells the customer itself, with what is coming.
      if actor = 'system' and not exists (select 1 from public.plans p where p.id = j.plan_id and p.kind = 'weather') then to_customer := w || ' is booked for ' || slot || '.'; end if;
      mails := true;
    when 'accept_offer' then to_worker := c || ' picked you for ' || slot || '.'; mails := true;
    when 'take_open' then to_customer := w || ' said yes for ' || slot || '.'; mails := true;
    when 'head_out' then to_customer := w || ' is on the way.'; now_matters := true;
    when 'start_booked' then to_customer := w || ' has started.'; now_matters := true;
    when 'start_arrived' then to_customer := w || ' is there and has started.'; now_matters := true;
    when 'reopen_booked', 'reopen_en_route' then to_customer := w || ' can''t make it, so other people can see it again.'; now_matters := true; mails := true;
    when 'cancel_booked', 'cancel_en_route' then
      now_matters := true;
      mails := true;
      if reason = 'weather' then
        to_customer := 'The forecast changed, so this visit is off. You won''t be charged.';
        to_worker := 'The forecast changed, so ' || slot || ' is off.';
      else
        if actor <> 'customer' then
          to_customer := case when reason = 'no_show' then w || ' says nobody was there.' when actor = 'worker' then w || ' can''t do it. Ask someone else.' else 'This booking was cancelled.' end;
        end if;
        if actor <> 'worker' then to_worker := case when reason = 'no_show' then c || ' says you didn''t come.' else slot || ' was cancelled.' end; end if;
      end if;
    when 'submit' then to_customer := w || ' is done. Look it over and approve it.'; mails := true;
    when 'request_fix' then to_worker := c || ' asks for a fix. Read what''s missing.'; mails := true;
    when 'approve' then to_worker := c || ' approved it. Your money is on its way.';
    when 'auto_release' then
      to_worker := 'It was approved. Your money is on its way.';
      to_customer := 'It was approved, since we didn''t hear from you.';
    when 'dispute_in_progress', 'dispute_submitted', 'dispute_completed' then
      mails := true;
      if actor <> 'customer' then to_customer := case actor when 'worker' then w || ' reported a problem.' else 'Nobody marked this done, so we''re checking.' end; end if;
      if actor <> 'worker' then to_worker := case actor when 'customer' then c || ' reported a problem.' else 'Nobody marked this done, so we''re checking.' end; end if;
    when 'resolve_complete', 'resolve_cancel' then
      to_customer := 'We looked into it and decided. See how it ended.';
      to_worker := to_customer;
      mails := true;
    else null;
  end case;
  if to_customer is not null then perform private.notify(j.customer_id, 'jobs', private.job_name(j), to_customer, link, 'job:' || j.id, now_matters, mails); end if;
  if to_worker is not null then perform private.notify(j.worker_id, 'jobs', private.job_name(j), to_worker, link, 'job:' || j.id, now_matters, mails); end if;
end $$;

-- True at night on this clock.
create function private.is_quiet(zone text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select extract(hour from now() at time zone zone) >= private.setting_int('quiet_from') or extract(hour from now() at time zone zone) < private.setting_int('quiet_to'));
end $$;

-- Alerts workers close by who do this kind of work. Pro plays no part in who hears first.
-- Finding who is close by takes a moment, so it never holds up the person posting, or a run that posts many.
create table private.new_posts (
  job_id uuid primary key references public.jobs on delete cascade,
  at timestamptz not null default clock_timestamp()
);
create index on private.new_posts (at);
alter table private.new_posts enable row level security;
create function private.tell_nearby(job uuid) returns void
language sql security definer set search_path = '' as $$
  insert into private.new_posts (job_id) select j.id from public.jobs j where j.id = job and j.state = 'open' and j.service_id is not null on conflict do nothing
$$;
create function private.alert_nearby() returns void
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  w record;
  told int;
  most int := private.setting_int('nearby_alert_people');
  began timestamptz := clock_timestamp();
  post uuid;
begin
  -- One at a time, or two runs would wait on each other's daily counts.
  if not pg_try_advisory_xact_lock(hashtextextended('alert_nearby', 0)) then return; end if;
  for post in select n.job_id from private.new_posts n join public.jobs x on x.id = n.job_id order by x.asap desc, n.at limit 200 loop
    delete from private.new_posts n where n.job_id = post;
    select * into j from public.jobs x where x.id = post;
    continue when j.state <> 'open';
    told := 0;
    for w in
      select p.user_id, p.time_zone, private.miles(j.point, p.location) as miles from public.worker_profiles p
      where p.status = 'active' and p.accepting and extensions.st_dwithin(p.location, j.point, 170000)
        and extensions.st_dwithin(p.location, j.point, (p.radius_miles + 3) * 1609.344)
        and exists (select 1 from public.worker_services s where s.worker_id = p.user_id and s.service_id = j.service_id)
        and exists (select 1 from private.push_tokens t where t.user_id = p.user_id)
        and not exists (select 1 from public.job_invites i where i.job_id = post and i.worker_id = p.user_id)
        and not exists (select 1 from public.offers o where o.job_id = post and o.worker_id = p.user_id)
      order by extensions.st_distance(p.location, j.point)
    loop
      continue when not private.may_do(w.user_id, j);
      -- Nobody is woken for a job that can wait. They hear about it in the morning, if it is still open.
      if not j.asap and private.is_quiet(w.time_zone) then
        insert into private.late_alerts (job_id, worker_id) values (post, w.user_id) on conflict do nothing;
      else
        perform private.alert(j, w.user_id, w.miles);
      end if;
      told := told + 1;
      exit when told >= most;
    end loop;
    exit when clock_timestamp() > began + interval '10 seconds';
  end loop;
end $$;
select cron.schedule('alert-nearby', '5 seconds', 'select private.alert_nearby() where exists (select 1 from private.new_posts)');

create table private.late_alerts (
  job_id uuid not null references public.jobs on delete cascade,
  worker_id uuid not null references auth.users on delete cascade,
  primary key (job_id, worker_id)
);
create index on private.late_alerts (worker_id);
alter table private.late_alerts enable row level security;

create function private.alert(j public.jobs, worker uuid, miles int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.within_limit('nearby:' || worker, private.setting_int('nearby_alerts_per_day'), '1 day') then return; end if;
  perform private.notify(worker, 'nearby', case when j.asap then 'Needed now: ' else 'New: ' end || private.job_name(j),
    case when j.price_cents is null then 'Open to offers' else private.dollars(j.price_cents) end || ', within ' || miles || ' miles.',
    '/job/' || j.id, 'nearby:' || j.id, pressing => j.asap, kept => false);
end $$;
create function private.morning_alerts() returns void
language plpgsql security definer set search_path = '' as $$
declare
  a record;
  j public.jobs;
begin
  for a in select l.job_id, l.worker_id, w.location from private.late_alerts l join public.worker_profiles w on w.user_id = l.worker_id
    where not private.is_quiet(w.time_zone) limit 500 for update of l skip locked loop
    delete from private.late_alerts l where l.job_id = a.job_id and l.worker_id = a.worker_id;
    select * into j from public.jobs x where x.id = a.job_id;
    if j.state = 'open' and private.may_do(a.worker_id, j) then perform private.alert(j, a.worker_id, private.miles(j.point, a.location)); end if;
  end loop;
end $$;
select cron.schedule('morning-alerts', '*/5 * * * *', 'select private.morning_alerts() where exists (select 1 from private.late_alerts)');

-- What became of a notification ------------------------------------------------------------------

-- A token that Apple or Google no longer knows is forgotten.
create function private.forget_token(gone text) returns void
language sql security definer set search_path = '' as $$ delete from private.push_tokens t where t.token = gone $$;

create function public.note_push(message_id bigint, ticket text default null, gone boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o private.outbox;
  whose uuid;
begin
  select * into o from private.outbox x where x.id = message_id and x.channel = 'push';
  if o.id is null then return; end if;
  if gone then
    delete from private.push_tokens t where t.token = o.recipient returning t.user_id into whose;
    -- That was the last phone we knew of, so what matters goes by email after all.
    if o.matters and whose is not null and not exists (select 1 from private.push_tokens t where t.user_id = whose) then
      perform private.mail(whose, o.subject, o.body || E'\n\nOpen the app to see it.');
    end if;
  end if;
  if ticket is not null then insert into private.push_tickets (id, token) values (ticket, o.recipient) on conflict do nothing; end if;
end $$;
-- Expo knows how it went after about fifteen minutes, and forgets after a day.
create function public.claim_receipts(sender_key text) returns setof text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_caller(sender_key);
  return query select t.id from private.push_tickets t where t.at < now() - interval '15 minutes' order by t.at limit 1000;
end $$;
create function public.finish_receipts(arrived text[], gone text[]) returns void
language sql security definer set search_path = '' as $$
  select private.forget_token(t.token) from private.push_tickets t where t.id = any (gone);
  delete from private.push_tickets t where t.id = any (arrived || gone);
$$;
select cron.schedule('push-receipts', '*/15 * * * *', $$
  select private.wake('send?receipts') where exists (select 1 from private.push_tickets where at < now() - interval '15 minutes')
$$);
create function private.sweep_notices() returns void
language sql security definer set search_path = '' as $$
  delete from private.push_tickets where at < now() - interval '1 day';
  delete from public.notices where at < now() - make_interval(days => private.setting_int('notice_days'));
  delete from private.push_tokens t where t.seen_at < now() - interval '180 days' or not exists (select 1 from auth.sessions s where s.id = t.session_id);
$$;
select cron.schedule('sweep-notices', '41 * * * *', 'select private.sweep_notices()');

grant execute on function public.save_push_token, public.read_notices to authenticated;
grant execute on function public.note_push, public.claim_receipts, public.finish_receipts to service_role;
