-- Checks on people, safety tools, and closing an account.
-- The staff side is in the next migration.

insert into public.settings (key, value, about) values
  ('deletion_wait_days', '7', 'Days a member can change their mind after asking us to delete their account.');
insert into public.settings (key, value, about, shown) values
  ('check_tries_per_month', '5', 'ID or background checks one member can start in 30 days. Each one costs us money.', false),
  ('background_valid_days', '365', 'Days a background check counts before it has to be done again.', false),
  ('recheck_per_thousand', '3', 'Out of 1,000 working members, how many are asked to show their face again each day.', false),
  ('recheck_days', '7', 'Days a worker has to answer a random face check.', false),
  ('new_phone_recheck_days', '3', 'Days a worker has to answer a face check after signing in on a new phone.', false),
  ('flagged_message_limit', '3', 'Messages about paying outside the app, or with contact details, in 30 days before staff are told.', false),
  ('reports_per_day', '20', 'Reports one member can send in a day.', false),
  ('second_approver_cents', '20000', 'Refunds of this much or more need a second person.', false),
  ('report_wait_days', '30', 'Days an open report about someone can hold up deleting their account.', true),
  ('ban_memory_days', '1095', 'Days we recognize someone who left while suspended or owing us money.', true),
  ('unpaid_wait_days', '60', 'Days an unpaid job can hold up deleting an account.', false);

-- Checks ---------------------------------------------------------------------------------------

-- One visit to the provider's own pages. What it found is never kept: only a state and one of our own words for why.
create table private.check_runs (
  ref text primary key,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('identity', 'background')),
  -- The provider's records of the person and the report, needed to read or erase them.
  person_ref text,
  report_ref text,
  state text not null default 'pending' check (state in ('pending', 'passed', 'review', 'failed')),
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  -- When the provider was last asked, so an older answer never replaces a newer one.
  read_at timestamptz,
  -- A pass counts from the first time, however often the provider repeats it.
  passed_at timestamptz,
  -- Whose name the provider saw, as a key, while a person decides about it.
  person_key text
);
create unique index one_open_check on private.check_runs (user_id, kind) where state = 'pending';
create index on private.check_runs (person_ref);
create index on private.check_runs (user_id, started_at);
alter table private.check_runs enable row level security;

-- Tells whether two accounts are one person, without keeping a name or a birthday.
do $$ begin
  perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'person_key');
end $$;
create table private.persons (
  user_id uuid primary key references auth.users on delete cascade,
  person_key text not null
);
create index on private.persons (person_key);
alter table private.persons enable row level security;
create function private.scrambled(what text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(lower(what), (select v.decrypted_secret from vault.decrypted_secrets v where v.name = 'person_key'), 'sha256'), 'hex')
$$;
create function private.person_key(who text) returns text
language sql stable security definer set search_path = '' as $$
  select private.scrambled(regexp_replace(who, '[^[:alnum:]|-]', '', 'g'))
$$;

-- How we recognize someone who left while suspended or owing money. Nothing here can be read back into a name, a number, or a card.
create table private.kept_out (
  key text not null,
  kind text not null check (kind in ('person', 'email', 'phone', 'card')),
  why text not null check (why in ('suspended', 'owes')),
  member_id uuid not null,
  at timestamptz not null default now(),
  primary key (key, kind, member_id)
);
create index on private.kept_out (at);
alter table private.kept_out enable row level security;

create function private.seen_before(member uuid, of_kind text, what text) returns void
language plpgsql security definer set search_path = '' as $$
declare k private.kept_out;
begin
  select * into k from private.kept_out x where x.kind = of_kind and x.key = private.scrambled(what) limit 1;
  if k.key is null then return; end if;
  -- An email belongs to one person. Numbers are handed on and cards are shared, so a person decides about those.
  if of_kind = 'email' then update public.accounts a set status = 'suspended' where a.user_id = member and a.status = 'active'; end if;
  insert into private.concerns (kind, member_id, detail, urgent)
  values ('came_back', member, 'Same ' || of_kind || ' as member ' || k.member_id || ', who left ' || case k.why when 'owes' then 'owing us money' else 'while suspended' end, true);
end $$;
create function private.on_contact() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and (tg_op = 'INSERT' or new.email is distinct from old.email) then perform private.seen_before(new.id, 'email', new.email); end if;
  if new.phone_confirmed_at is not null and (tg_op = 'INSERT' or new.phone is distinct from old.phone or old.phone_confirmed_at is null) then
    perform private.seen_before(new.id, 'phone', new.phone);
  end if;
  return new;
end $$;
-- Runs after "new_member", which makes the account.
create trigger seen_before after insert or update of email, phone, phone_confirmed_at on auth.users
  for each row execute function private.on_contact();

-- The "check" function calls this as the member before it asks a provider. Returns the open visit, if there is one.
create function public.may_start_check(kind text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_member();
  v public.verifications;
begin
  select * into v from public.verifications x where x.user_id = me and x.kind = may_start_check.kind;
  if kind = 'background' then
    if not exists (select 1 from public.verifications x where x.user_id = me and x.kind = 'identity' and x.status = 'passed') then
      perform private.fail('id_first');
    end if;
    if not exists (select 1 from public.worker_profiles w where w.user_id = me) then perform private.fail('not_a_worker'); end if;
    if v.problem = 'adverse' then perform private.fail('not_possible_now'); end if;
    if v.status = 'passed' and v.expires_at > now() + interval '30 days' then perform private.fail('already_done'); end if;
  elsif kind = 'identity' then
    if v.status = 'passed' and v.recheck_by is null then perform private.fail('already_done'); end if;
  else
    perform private.fail('not_possible_now');
  end if;
  if v.status = 'review' then perform private.fail('in_review'); end if;
  return (select r.ref from private.check_runs r where r.user_id = me and r.kind = may_start_check.kind and r.state = 'pending');
end $$;

-- Counted only when a new visit is about to be paid for.
create function public.may_pay_for_check() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member();
begin
  if (select count(*) from private.check_runs r where r.user_id = me and r.started_at > now() - interval '30 days')
    >= private.setting_int('check_tries_per_month')
    or not private.within_limit('check:' || me, private.setting_int('check_tries_per_month') * 2, '1 day') then
    perform private.fail('too_many');
  end if;
end $$;

-- Returns the visit to use: this one, or the one another tap opened a moment earlier.
create function public.start_check(member uuid, kind text, ref text, person text default null) returns text
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.check_runs (ref, user_id, kind, person_ref) values (start_check.ref, member, start_check.kind, person)
  on conflict do nothing;
  insert into public.verifications as v (user_id, kind, status, problem) values (member, start_check.kind, 'pending', 'needs_you')
  on conflict on constraint verifications_pkey do update set problem = 'needs_you', updated_at = now(),
    -- Someone already cleared stays cleared while they do it again.
    status = case when v.status = 'passed' then 'passed' else 'pending' end;
  perform private.ping(member, 'checks', null);
  return (select r.ref from private.check_runs r where r.user_id = member and r.kind = start_check.kind and r.state = 'pending');
end $$;

-- A webhook names the visit, the person, or the report. This finds the rest.
create function public.find_check(any_ref text) returns table (ref text, kind text, person text, report text, state text, member uuid)
language sql stable security definer set search_path = '' as $$
  select r.ref, r.kind, r.person_ref, r.report_ref, r.state, r.user_id from private.check_runs r
  where any_ref in (r.ref, r.person_ref, r.report_ref) order by r.started_at desc limit 1
$$;
create function public.my_open_check(member uuid, kind text) returns text
language sql stable security definer set search_path = '' as $$
  select r.ref from private.check_runs r where r.user_id = member and r.kind = my_open_check.kind and r.state in ('pending', 'review')
  order by r.started_at desc limit 1
$$;

-- outcome: {"state": pending|passed|review|failed, "problem", "adult", "person", "report"} as the provider has it now.
-- "person" is a name and birthday. It is turned into a key here and not stored.
create function public.note_check(ref text, outcome jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r private.check_runs;
  v public.verifications;
  said text := outcome ->> 'state';
  why text := outcome ->> 'problem';
  who text := nullif(outcome ->> 'person', '');
  asked timestamptz := coalesce((outcome ->> 'read_at')::timestamptz, clock_timestamp());
  other uuid;
  told text;
begin
  select * into r from private.check_runs x where x.ref = note_check.ref for update;
  -- An ID check that passed or went to staff never changes. One that failed can: people try again on the same page.
  -- A background report can always change: people dispute them.
  if r.ref is null or (r.kind = 'identity' and r.state in ('passed', 'review')) then return; end if;
  -- Only the newest visit speaks for the member.
  if exists (select 1 from private.check_runs x where x.user_id = r.user_id and x.kind = r.kind and x.started_at > r.started_at) then return; end if;
  if exists (select 1 from public.accounts a where a.user_id = r.user_id and a.status = 'erased') then return; end if;
  if r.read_at > asked then return; end if;
  select * into v from public.verifications x where x.user_id = r.user_id and x.kind = r.kind for update;
  if v.problem = 'under_18' then return; end if;
  -- Staff said this report is not about them. The provider saying "clear" again does not change whose it is.
  if r.kind = 'background' and r.state = 'failed' and v.problem = 'not_confirmed' and said = 'passed' then return; end if;

  who := private.person_key(who);
  if r.kind = 'identity' and said = 'passed' then
    if not (outcome ->> 'adult')::boolean then
      said := 'failed'; why := 'under_18';
    elsif (outcome ->> 'adult')::boolean is null or who is null then
      said := 'review'; why := 'unsure';
    else
      perform pg_advisory_xact_lock(hashtextextended('person:' || who, 0));
      select p.user_id into other from private.persons p where p.person_key = who and p.user_id <> r.user_id limit 1;
      other := coalesce(other, (select k.member_id from private.kept_out k where k.kind = 'person' and k.key = who limit 1));
      if exists (select 1 from private.persons p where p.user_id = r.user_id and p.person_key = who) then
        null; -- The person we know, or one that staff already looked at.
      elsif other is not null then
        said := 'review'; why := 'unsure';
        insert into private.concerns (kind, member_id, detail) values ('same_person', r.user_id, 'Same name and birthday as member ' || other);
      elsif exists (select 1 from private.persons p where p.user_id = r.user_id and p.person_key <> who) then
        said := 'review'; why := 'unsure';
        insert into private.concerns (kind, member_id, detail, urgent)
        values ('different_person', r.user_id, 'A later face check matched an ID with another name or birthday', true);
      else
        insert into private.persons values (r.user_id, who) on conflict (user_id) do nothing;
      end if;
    end if;
  -- A clean report counts only for the person whose ID we checked, not for a friend's name typed on the provider's page.
  elsif said = 'passed' and r.passed_at is null and not exists (select 1 from private.persons p where p.user_id = r.user_id and p.person_key = who) then
    said := 'review'; why := 'unsure';
    if v.problem is distinct from 'unsure' then
      insert into private.concerns (kind, member_id, detail, urgent)
      values ('different_person', r.user_id, 'The background report has another name or birthday than their ID, or none', true);
    end if;
  end if;

  update private.check_runs x set state = case said when 'pending' then 'pending' else said end,
    report_ref = coalesce(outcome ->> 'report', x.report_ref), read_at = asked, person_key = coalesce(who, x.person_key),
    passed_at = coalesce(x.passed_at, case when said = 'passed' then now() end), finished_at = case when said <> 'pending' then now() end
  where x.ref = r.ref returning * into r;
  if said = v.status and why is not distinct from v.problem and said <> 'passed' then return; end if;

  update public.verifications x set updated_at = now(), problem = case when said <> 'passed' then why end,
    status = case
      -- An unfinished or stopped repeat does not undo the last good check. Its own end date does.
      when x.status = 'passed' and (said = 'pending' or (said = 'failed' and why in ('stopped', 'declined', 'needs_you'))) then 'passed'
      else said end,
    expires_at = case when said = 'passed' and r.kind = 'background' then r.passed_at + make_interval(days => private.setting_int('background_valid_days'))
      else x.expires_at end,
    recheck_by = case when said = 'passed' then null else x.recheck_by end,
    told_days = case when said = 'passed' then null else x.told_days end
  where x.user_id = r.user_id and x.kind = r.kind;

  if said = 'review' and v.status <> 'review' and (r.kind = 'identity' or why <> 'unsure') then
    insert into private.concerns (kind, member_id, detail) values (r.kind || '_review', r.user_id, why);
  end if;
  if why = 'under_18' then
    insert into private.concerns (kind, member_id, detail, urgent) values ('under_18', r.user_id, 'Their ID says they are under 18. The account is suspended.', true);
    if exists (select 1 from public.accounts a where a.user_id = r.user_id and a.status in ('active', 'closing')) then
      perform private.stop_member(r.user_id, null, 'Under 18');
    end if;
  end if;
  told := case
    when said = 'passed' and r.kind = 'identity' then 'We checked your ID. You can now offer everyday jobs.'
    when said = 'passed' then 'Your background check is done. You can now offer work in people''s homes and with their pets.'
    when why = 'pre_adverse' then 'Something in your background check may stop you from doing some jobs. The company that ran it has emailed you a copy and your rights. You can tell them if anything is wrong before we decide.'
    when why = 'adverse' then 'We decided not to approve you for work that needs a background check. The company that ran it has emailed you the reasons, a copy, and how to dispute it. You can still do jobs that do not need one.'
    when said = 'failed' and why <> 'under_18' then 'Your check did not go through. Open the app, go to Work, and we''ll show you what to do.' end;
  if told is not null and (said <> v.status or why is distinct from v.problem) then
    perform private.mail(r.user_id, case r.kind when 'identity' then 'Your ID check' else 'Your background check' end, told);
  end if;
  perform private.ping(r.user_id, 'checks', null);
end $$;

-- Face checks at random, and reminders before something runs out.
create function private.watch_checks() returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  days int;
begin
  for r in
    update public.verifications v set recheck_by = now() + make_interval(days => private.setting_int('recheck_days'))
    from public.worker_profiles w
    where w.user_id = v.user_id and w.status = 'active' and v.kind = 'identity' and v.status = 'passed' and v.recheck_by is null
      and v.updated_at < now() - interval '90 days' and random() * 1000 < private.setting_int('recheck_per_thousand')
    returning v.user_id
  loop
    perform private.ask_face(r.user_id);
  end loop;
  for r in
    select 'license' as what, l.id::text as id, l.worker_id as member, initcap(l.trade) || ' license, ' || l.state as name, l.told_days,
      l.expires_on - current_date as days
    from public.worker_licenses l where l.status = 'approved' and l.expires_on - current_date <= 30
    union all
    select 'check', v.user_id::text, v.user_id, 'background check', v.told_days, ceil(extract(epoch from v.expires_at - now()) / 86400)::int
    from public.verifications v where v.kind = 'background' and v.status = 'passed' and v.expires_at < now() + interval '30 days'
  loop
    days := case when r.days < 0 then -1 when r.days <= 7 then 7 else 30 end;
    continue when r.told_days <= days;
    if r.what = 'license' then update public.worker_licenses set told_days = days where id = r.id::uuid;
    else update public.verifications set told_days = days where user_id = r.id::uuid and kind = 'background'; end if;
    perform private.mail(r.member, 'Your ' || r.name || case when days < 0 then ' has run out' else ' runs out soon' end,
      case when days < 0 then 'Jobs that need it are off until you renew it.' else 'It runs out in ' || greatest(r.days, 0) || ' days. Jobs that need it stop then.' end
      || E'\n\nOpen the app and go to Work to renew it.');
  end loop;
  -- Someone about to go to a job they are no longer cleared for.
  insert into private.concerns (kind, member_id, job_id, detail, urgent)
  select 'not_cleared', j.worker_id, j.id, 'Booked, but no longer cleared for this job', true from public.jobs j
  where j.state = 'booked' and j.starts_at < now() + interval '48 hours' and not private.may_do(j.worker_id, j)
    and not exists (select 1 from private.concerns c where c.job_id = j.id and c.kind = 'not_cleared');
end $$;
create function private.ask_face(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.mail(member, 'Show us it''s still you',
    'To keep everyone safe we sometimes ask workers for a quick photo of their face and ID. Open the app, go to Work, and tap ID check. '
    || 'If it is not done in time, new jobs pause until it is.');
  perform private.ping(member, 'checks', null);
  perform private.notify(member, 'account', 'Show us it''s still you', 'A quick face check keeps your work page live.', '/check/identity');
end $$;
select cron.schedule('watch-checks', '17 15 * * *', 'select private.watch_checks()');

-- Phones ---------------------------------------------------------------------------------------

-- Whether a phone runs the real app. A sign to weigh, never the only reason for anything.
create table private.phones (
  id uuid primary key,
  user_id uuid not null references auth.users on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  key_id text,
  public_key text,
  used_count bigint not null default 0,
  first_seen timestamptz not null default now(),
  proved_at timestamptz
);
create index on private.phones (user_id);
alter table private.phones enable row level security;
create table private.challenges (
  user_id uuid primary key references auth.users on delete cascade,
  value text not null,
  expires_at timestamptz not null
);
alter table private.challenges enable row level security;

create function public.new_challenge() returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  made text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if me is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  if not private.within_limit('proof:' || me, 60, '1 hour') then perform private.fail('too_many'); end if;
  insert into private.challenges values (me, made, now() + interval '5 minutes')
  on conflict (user_id) do update set value = excluded.value, expires_at = excluded.expires_at;
  return made;
end $$;
-- Works once.
create function public.take_challenge(member uuid) returns text
language sql security definer set search_path = '' as $$
  delete from private.challenges c where c.user_id = member and c.expires_at > now() returning c.value
$$;
create function public.find_phone(phone uuid, member uuid) returns table (key_id text, public_key text, used_count bigint)
language sql stable security definer set search_path = '' as $$
  select p.key_id, p.public_key, p.used_count from private.phones p where p.id = phone and p.user_id = member
$$;
-- The stores' reviewers share two accounts of ours on many phones. Nobody can show a face for those.
create table private.review_members (user_id uuid primary key references auth.users on delete cascade);
alter table private.review_members enable row level security;
create function public.note_phone(phone uuid, member uuid, platform text, proved boolean, key text default null, public_key text default null,
  used bigint default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare fresh boolean;
begin
  delete from private.phones p where p.id = phone and p.user_id <> member;
  insert into private.phones as p (id, user_id, platform, key_id, public_key, used_count, proved_at)
  values (phone, member, note_phone.platform, key, note_phone.public_key, used, case when proved then now() end)
  on conflict (id) do update set key_id = coalesce(excluded.key_id, p.key_id), public_key = coalesce(excluded.public_key, p.public_key),
    used_count = greatest(excluded.used_count, p.used_count), proved_at = coalesce(excluded.proved_at, p.proved_at)
  returning xmax = 0 into fresh;
  -- An account handed to someone else usually moves to another phone.
  if fresh and (select count(*) from private.phones p where p.user_id = member) > 1
    and not exists (select 1 from private.review_members r where r.user_id = member) then
    update public.verifications v set recheck_by = least(v.recheck_by, now() + make_interval(days => private.setting_int('new_phone_recheck_days')))
    where v.user_id = member and v.kind = 'identity' and v.status = 'passed'
      and exists (select 1 from public.worker_profiles w where w.user_id = member and w.status = 'active');
    if found then perform private.ask_face(member); end if;
  end if;
end $$;
create function private.proved_lately(member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.phones p where p.user_id = member and p.proved_at > now() - interval '30 minutes')
$$;

-- What people write ------------------------------------------------------------------------------

create table private.message_rules (
  id bigint generated always as identity primary key,
  -- Matched at the start of a word, ignoring case.
  pattern text not null unique,
  kind text not null check (kind in ('payment', 'abuse')),
  about text not null
);
alter table private.message_rules enable row level security;
create trigger audit after insert or update or delete on private.message_rules for each row execute function private.audit('id');
insert into private.message_rules (pattern, kind, about) values
  ('(venmo|zelle|cash ?app|pay ?pal|apple cash|western union|money ?gram|bitcoin|crypto\M|gift ?cards?\M)', 'payment', 'Other ways to pay'),
  ('(pay|paid|payment|settle up) (me |you |him |her |them )?(directly|in cash|with cash|by check|under the table|(outside|off) (of )?(the |this )?app)', 'payment', 'Paying outside the app'),
  ('(cash only|(do|keep|take) (this|it) off (the |this )?(app|platform)|(skip|avoid|save on) the fees?\M|cancel (it |this |the job )?(on|in) (the |this )?app)', 'payment', 'Leaving the app'),
  ('(i''?ll|i will|i''?m going to|i''?m gonna|gonna) (kill|hurt|rape|shoot|stab|beat) (you|ur|your (wife|husband|kid|kids|family|dog))\M(?! (a|an|some|over|up)\M)', 'abuse', 'Threats'),
  ('kill yourself', 'abuse', 'Threats'),
  ('(send|show) (me )?(your |some )?(nudes?|naked (pics?|photos?|pictures?))\M', 'abuse', 'Sexual demands'),
  ('(wanna|want to|let''?s) (f+u+c+k|hook ?up|have sex)\M', 'abuse', 'Sexual demands');

create function private.message_about(said text) returns text
language sql stable security definer set search_path = '' as $$
  -- Also read with "ven-mo" and "v e n m o" put back together, and with the marks between words as spaces.
  with forms as (select normalize(said, nfkc) as f),
    all_forms as (select f from forms union all select translate(f, '-_.*', '    ') from forms
      union all select regexp_replace(regexp_replace(f, '(?<=[a-z])[-_.*]+(?=[a-z])', '', 'gi'), '(?<![[:alnum:]])([a-z]) (?=[a-z](?![[:alnum:]]))', '\1', 'gi') from forms)
  select r.kind from private.message_rules r where exists (select 1 from all_forms a where a.f ~* ('\m' || r.pattern)) order by r.kind limit 1
$$;

-- Takes out phone numbers and email addresses.
create function private.without_contacts(said text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(said,
    '(?<![0-9])(\+?1[ ._/-]{0,3})?(\([2-9][0-9]{2}\)|[2-9][0-9]{2})[ ._/-]{0,3}[0-9]{3}[ ._/-]{0,3}[0-9]{2}[ ._/-]{0,3}[0-9]{2}(?![0-9])', '[number removed]', 'g'),
    -- One digit at a time.
    '(?<![0-9])[2-9]([ ._/-]{1,3}[0-9]){9}(?![0-9])', '[number removed]', 'g'),
    '[[:alnum:]._%+-]+ at [[:alnum:]-]+ dot (com|net|org|edu|io|me|us)\M', '[email removed]', 'gi'),
    '[[:alnum:]._%+-]+ ?(@|\(at\)|\[at\]) ?[[:alnum:]-]+( ?(\.|\(dot\)|\[dot\]) ?[[:alnum:]-]+)*( ?(\.|\(dot\)|\[dot\]) ?)[a-z]{2,}', '[email removed]', 'gi')
$$;

-- For notes and extras between two people on a job. Being asked to pay outside the app belongs in a complaint, so some may say it.
create function private.between_them(said text, no_payment boolean default true) returns text
language plpgsql stable security definer set search_path = '' as $$
declare about text := private.message_about(said);
begin
  if about = 'abuse' then perform private.fail('not_said_here'); end if;
  if about = 'payment' and no_payment then perform private.fail('no_outside_payment'); end if;
  return private.without_contacts(said);
end $$;

-- For anything other members read before they have agreed to meet. A job may link to the shelf that needs putting together.
create function private.keep_it_here(said text, no_links boolean default true) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.without_contacts(said) is distinct from said
    or (no_links and said ~* '(https?:|\mwww\.|\m[a-z0-9-]+\.(com|net|org|biz|me)\M|(^|\s)@[a-z0-9_.]{3,})') then perform private.fail('no_contact_details'); end if;
  case private.message_about(said)
    when 'payment' then perform private.fail('no_outside_payment');
    when 'abuse' then perform private.fail('not_said_here');
    else null;
  end case;
end $$;

create function private.check_public_words() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'profiles' then
    perform private.keep_it_here(new.display_name);
    if new.display_name ~* '(https?:|www\.|\.com\M|@)' or new.display_name ~ '[0-9]{4}' then perform private.fail('bad_name'); end if;
  else
    perform private.keep_it_here(new.about);
  end if;
  return new;
end $$;
create trigger check_words before insert or update of display_name on public.profiles
  for each row when (new.display_name is not null) execute function private.check_public_words();
create trigger check_words before insert or update of about on public.worker_profiles
  for each row when (new.about is not null) execute function private.check_public_words();

-- Staff hear about it once in 30 days, not at every message.
create function private.count_flagged(member uuid, job uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  select count(*) into n from public.messages m where m.sender_id = member and m.flag is not null and m.sent_at > now() - interval '30 days';
  if n >= private.setting_int('flagged_message_limit') and not exists (
    select 1 from private.concerns c where c.kind = 'outside_payment' and c.member_id = member and c.at > now() - interval '30 days') then
    insert into private.concerns (kind, member_id, job_id, detail)
    values ('outside_payment', member, job, n || ' messages in 30 days about paying outside the app or with contact details');
  end if;
end $$;

create table private.held_reviews (
  job_id uuid not null,
  author_id uuid not null,
  body text not null,
  primary key (job_id, author_id),
  foreign key (job_id, author_id) references public.reviews on delete cascade
);
alter table private.held_reviews enable row level security;

-- Reports --------------------------------------------------------------------------------------

create table public.reports (
  -- Chosen by the phone, so sending it twice makes one report.
  id uuid primary key,
  reporter_id uuid not null references auth.users on delete cascade,
  member_id uuid not null references auth.users on delete cascade,
  job_id uuid references public.jobs on delete set null,
  about text not null check (about in ('person', 'job', 'message', 'photo', 'review')),
  item uuid,
  kind text not null check (kind in ('danger', 'harassment', 'outside_payment', 'scam', 'discrimination', 'not_allowed', 'not_them', 'under_18', 'other')),
  note text not null default '' check (length(note) <= 1000),
  -- The words as they were, so deleting them later does not hide them.
  said text,
  at timestamptz not null default now(),
  closed_at timestamptz
);
create index on public.reports (reporter_id, at desc);
create index on public.reports (member_id);
create index on public.reports (job_id);
alter table public.reports enable row level security;
-- The person reported is never told who did it.
create policy "members read reports they sent" on public.reports for select to authenticated using (reporter_id = (select auth.uid()));
grant select on public.reports to authenticated, service_role;

create function public.report(new_id uuid, about text, kind text, note text, member uuid default null, job uuid default null, item uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  whom uuid;
  j public.jobs;
  words text;
  on_job uuid;
begin
  if me is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  if exists (select 1 from public.reports r where r.id = new_id and r.reporter_id = me) then return; end if;
  if not private.within_limit('report:' || me, private.setting_int('reports_per_day'), '1 day') then perform private.fail('too_many'); end if;
  select * into j from public.jobs x where x.id = job;
  case about
    when 'message' then
      select m.sender_id, t.job_id, m.body into whom, job, words from public.messages m join public.threads t on t.job_id = m.job_id and t.worker_id = m.worker_id
      where m.id = item and me in (t.customer_id, t.worker_id);
    when 'photo' then
      select p.added_by, p.job_id into whom, job from public.job_photos p join public.jobs x on x.id = p.job_id
      where p.id = item and p.ready and (x.customer_id = me or private.sees_photos(p.job_id, p.kind));
    when 'job' then
      if me in (j.customer_id, j.worker_id) or (j.state = 'open' and private.may_do(me, j)) then
        whom := j.customer_id;
        words := concat_ws(' / ', j.title, nullif(j.details, ''));
      end if;
    when 'review' then
      -- Anyone may report one they can read on a worker's page.
      select r.author_id, r.job_id, r.body, case when me in (x.customer_id, x.worker_id) then x.id end into whom, on_job, words, job
      from public.reviews r join public.jobs x on x.id = r.job_id where r.shown_at is not null and (r.id = item or (r.job_id = report.job and r.subject_id = me));
    else
      if exists (select 1 from public.worker_profiles w where w.user_id = member and w.status = 'active')
        or exists (select 1 from public.threads t where (t.customer_id = me and t.worker_id = member) or (t.worker_id = me and t.customer_id = member)) then
        whom := member;
        words := (select concat_ws(' / ', p.display_name, w.about) from public.profiles p left join public.worker_profiles w on w.user_id = p.user_id where p.user_id = member);
      end if;
      -- A job belongs to a report about a person only when both were on it.
      if not (coalesce(me in (j.customer_id, j.worker_id), false) and coalesce(member in (j.customer_id, j.worker_id), false)) then job := null; end if;
  end case;
  if whom = me then perform private.fail('your_own'); end if;
  if whom is null then raise exception 'not_found' using errcode = '42501'; end if;
  insert into public.reports (id, reporter_id, member_id, job_id, about, item, kind, note, said)
  values (new_id, me, whom, job, about, item, kind, trim(coalesce(note, '')), nullif(words, ''));
  insert into private.concerns (kind, member_id, job_id, item, detail, urgent)
  values ('report', whom, coalesce(on_job, job), new_id, kind, kind in ('danger', 'under_18'));
end $$;

-- Sharing a job with someone you trust -----------------------------------------------------------

-- Only a fingerprint of the link is kept, so nobody can read the links out of here.
create table private.shared_trips (
  link_hash text primary key,
  job_id uuid not null references public.jobs on delete cascade,
  member_id uuid not null references auth.users on delete cascade,
  at timestamptz not null default now()
);
create index on private.shared_trips (job_id, member_id);
create index on private.shared_trips (member_id);
alter table private.shared_trips enable row level security;

create function public.share_job(job uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  link text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not exists (select 1 from public.jobs j where j.id = job and me in (j.customer_id, j.worker_id)) then
    raise exception 'not_your_job' using errcode = '42501';
  end if;
  if not exists (select 1 from public.jobs j where j.id = job and j.state in ('booked', 'en_route', 'in_progress')) then
    perform private.fail('not_possible_now');
  end if;
  if not private.within_limit('share:' || me, 20, '1 day') then perform private.fail('too_many'); end if;
  insert into private.shared_trips (link_hash, job_id, member_id) values (encode(extensions.digest(link, 'sha256'), 'hex'), job, me);
  return link;
end $$;
create function public.stop_sharing(job uuid) returns void
language sql security definer set search_path = '' as $$
  delete from private.shared_trips s where s.job_id = job and s.member_id = auth.uid()
$$;
create function public.sharing(job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.shared_trips s where s.job_id = job and s.member_id = auth.uid())
$$;
create function private.first_name(member uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select coalesce(nullif(split_part(trim(p.display_name), ' ', 1), ''), 'Someone') from public.profiles p where p.user_id = member);
end $$;
-- What someone with the link sees: first names, the job, and how it is going. Never the street address, which belongs to the customer.
create function public.shared_trip(link text) returns table (from_name text, with_name text, title text, city text, in_state text, state text,
  starts_at timestamptz, ends_at timestamptz, time_zone text, changed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select private.first_name(s.member_id), private.first_name(case when s.member_id = j.customer_id then j.worker_id else j.customer_id end),
    j.title, j.city, j.in_state::text, j.state, j.starts_at, j.ends_at, j.time_zone, j.state_since
  from private.shared_trips s join public.jobs j on j.id = s.job_id
  where s.link_hash = encode(extensions.digest(link, 'sha256'), 'hex') and s.member_id in (j.customer_id, j.worker_id)
    and (j.state in ('booked', 'en_route', 'in_progress') or j.state_since > now() - interval '4 hours')
$$;

-- A picture the check turned away is never stored.
create function public.refuse_photo(photo uuid, why text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.job_photos;
begin
  delete from public.job_photos x where x.id = photo and not x.ready and not x.held returning * into p;
  if p.id is not null then
    insert into private.concerns (kind, member_id, job_id, detail) values ('photo_refused', p.added_by, p.job_id, left(why, 200));
  end if;
end $$;

-- Stopping a member --------------------------------------------------------------------------------

-- Ends what has not started. Work under way can still be finished, approved, and paid.
create function private.stop_plans(member uuid, actor text, staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  for j in select * from public.jobs x where member in (x.customer_id, x.worker_id) and x.state in ('held', 'open', 'booked', 'en_route')
    order by x.id for update loop
    if j.state = 'open' then perform private.move_job(j.id, 'withdraw', case actor when 'system' then 'admin' else actor end, staff);
    elsif j.state = 'held' then perform private.move_job(j.id, 'reject_hold', case actor when 'customer' then 'system' else actor end, staff);
    elsif j.worker_id = member then perform private.drop_worker(j, case actor when 'customer' then 'system' else actor end, staff, 'other', null);
    else perform private.move_job(j.id, 'cancel_' || j.state, actor, staff, 'other'); end if;
  end loop;
  for j in update public.offers o set state = 'withdrawn' from public.jobs x where x.id = o.job_id and o.worker_id = member and o.state = 'sent' returning x.* loop
    perform private.ping(j.customer_id, 'offer', j.id);
  end loop;
  delete from public.job_invites i using public.jobs x where x.id = i.job_id and i.worker_id = member and x.state in ('held', 'open');
  perform private.halt_plans(member);
end $$;
create function private.stop_member(member uuid, staff uuid, why text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.accounts a set status = 'suspended' where a.user_id = member and a.status in ('active', 'closing');
  if not found then perform private.fail('not_possible_now'); end if;
  perform private.stop_plans(member, case when staff is null then 'system' else 'admin' end, staff);
  insert into private.audit_log (actor, action, target, after) values (staff, 'suspend', 'accounts:' || member, jsonb_build_object('note', why));
  perform private.mail(member, 'Your account is suspended',
    'You can''t post or take jobs for now. Work you already started can be finished and paid. To ask about this, reply to this email.');
  perform private.ping(member, 'account', null);
end $$;

-- Closing an account -----------------------------------------------------------------------------

-- Records held outside the database that go when an account does.
create table private.erasures (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('photo', 'customer', 'membership', 'identity', 'background', 'apple')),
  ref text not null,
  tries int not null default 0,
  next_try_at timestamptz not null default now(),
  done_at timestamptz,
  problem text
);
create index on private.erasures (next_try_at) where done_at is null;
alter table private.erasures enable row level security;

create function public.close_account() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not private.signed_in_recently() then raise exception 'sign_in_again' using errcode = '42501'; end if;
  if exists (select 1 from private.staff s where s.user_id = me) then perform private.fail('staff_account'); end if;
  if exists (select 1 from public.accounts a where a.user_id = me and a.closing_at is not null) then return; end if;
  if exists (select 1 from public.jobs j where me in (j.customer_id, j.worker_id)
    and j.state in ('booked', 'en_route', 'in_progress', 'submitted', 'disputed')) then
    perform private.fail('jobs_open');
  end if;
  -- After the date is set a suspended member stays suspended, so closing and coming back undoes nothing.
  update public.accounts a set closing_at = now(), status = case a.status when 'active' then 'closing' else a.status end where a.user_id = me;
  perform private.stop_plans(me, 'customer', me);
  perform private.mail(me, 'We''re deleting your account',
    'Your account is hidden now and will be deleted in ' || private.setting_int('deletion_wait_days') || ' days, or once your last payment has settled if that is later. '
    || 'To keep it, sign in and tap "Keep my account".' || E'\n\n' || 'If you have Pro, cancel it in the App Store or Google Play. Deleting your account does not stop a store subscription.');
end $$;
create function public.keep_account() returns void
language sql security definer set search_path = '' as $$
  update public.accounts a set closing_at = null, status = case a.status when 'closing' then 'active' else a.status end
  where a.user_id = auth.uid() and a.closing_at is not null and a.status <> 'erased'
$$;

-- Money or a problem that is not settled yet.
create function private.unsettled(member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jobs j where member in (j.customer_id, j.worker_id) and (
      j.state in ('booked', 'en_route', 'in_progress', 'submitted', 'disputed')
      or (j.state = 'completed' and j.completed_at > now() - make_interval(hours => private.setting_int('dispute_window_hours')))))
    or exists (select 1 from public.payments p where member in (p.customer_id, p.worker_id) and (
      (p.goal <> 'void' and p.state in ('planned', 'authorized')) or p.bank_dispute = 'open' or private.payment_busy(p.id)
      or (p.customer_id = member and p.state = 'failed' and p.goal = 'capture' and p.kind <> 'tip'
        and p.created_at > now() - make_interval(days => private.setting_int('unpaid_wait_days')))))
    or exists (select 1 from public.earnings e where e.worker_id = member and e.state = 'waiting')
    or exists (select 1 from public.refunds r where r.customer_id = member and r.state in ('sending', 'failed'))
    -- Deleting an account does not make a report go away before someone has read it.
    or exists (select 1 from private.concerns c where c.member_id = member and c.closed_at is null and (c.urgent or c.kind = 'report')
      and c.at > now() - make_interval(days => private.setting_int('report_wait_days')))
$$;

-- What ends someone's Sign in with Apple. Apple asks for it to be used when they delete their account.
create table private.apple_links (
  user_id uuid primary key references auth.users on delete cascade,
  token text not null
);
alter table private.apple_links enable row level security;
create function public.may_link_apple() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  return auth.uid() is not null and private.within_limit('apple:' || auth.uid(), 10, '1 hour');
end $$;
grant execute on function public.may_link_apple to authenticated;
create function public.keep_apple(member uuid, token text) returns void
language sql security definer set search_path = '' as $$
  insert into private.apple_links values (member, keep_apple.token) on conflict (user_id) do update set token = excluded.token
$$;
grant execute on function public.keep_apple to service_role;

-- What stays is money: amounts, dates, the town, and the kind of work, with nothing that says who it was.
create function private.erase_member(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  -- Someone we suspended, or who owes us, cannot simply start again. We keep a few scrambled keys for that, and only for so long.
  keep_why text := case when (select status = 'suspended' from public.accounts where user_id = member) then 'suspended'
    when private.still_owed(member) > 0 then 'owes' end;
begin
  insert into private.erasures (kind, ref)
  select 'photo', p.id::text from public.job_photos p join public.jobs j on j.id = p.job_id where p.added_by = member or j.customer_id = member
  union all select 'customer', b.customer_ref from private.payers b where b.user_id = member
  union all select 'apple', a.token from private.apple_links a where a.user_id = member
  union all select 'membership', member::text from public.memberships m where m.user_id = member
  union all select r.kind, case r.kind when 'identity' then r.ref else r.person_ref end from private.check_runs r
    where r.user_id = member and (r.kind = 'identity' or r.person_ref is not null);
  delete from private.apple_links where user_id = member;
  if keep_why is not null then
    insert into private.kept_out (key, kind, why, member_id)
    select p.person_key, 'person', keep_why, member from private.persons p where p.user_id = member
    union select private.scrambled(u.email), 'email', keep_why, member from auth.users u where u.id = member and u.email is not null and keep_why = 'suspended'
    union select private.scrambled(u.phone), 'phone', keep_why, member from auth.users u where u.id = member and u.phone_confirmed_at is not null and keep_why = 'suspended'
    union select private.scrambled(c.fingerprint), 'card', keep_why, member from public.cards c where c.user_id = member and keep_why = 'suspended'
    on conflict do nothing;
  end if;
  delete from public.job_photos p using public.jobs j where j.id = p.job_id and (p.added_by = member or j.customer_id = member);
  delete from public.job_addresses a using public.jobs j where j.id = a.job_id and j.customer_id = member;
  update public.jobs set details = '', answers = '{}', title = case when service_id is null then 'Something else' else title end where customer_id = member;
  update public.job_events set note = null where actor_id = member and note is not null;
  update public.messages set body = 'Deleted', flag = null where sender_id = member;
  update public.threads set last_body = 'Deleted' where last_from = member;
  update public.offers set message = '', stages = (select jsonb_agg(s || jsonb_build_object('title', 'Stage ' || n) order by n) from jsonb_array_elements(stages) with ordinality x(s, n))
  where worker_id = member;
  update public.change_orders set title = 'Extra', reason = '' where worker_id = member;
  update public.job_parts p set title = initcap(p.kind) from public.jobs j where j.id = p.job_id and j.worker_id = member and p.kind <> 'whole';
  update public.earnings e set title = 'Work' where e.worker_id = member and exists (select 1 from public.payments q join public.job_parts p on p.id = q.part_id
    where q.id = e.payment_id and p.kind <> 'whole');
  update public.reports set note = '' where reporter_id = member and note <> '';
  update public.reports set said = null where member_id = member and said is not null;
  update private.concerns set detail = null, note = null where member_id = member and (detail is not null or note is not null);
  -- Reviews they wrote are about someone else, and never named them. Reviews about them are about nobody now.
  update public.reviews set body = '' where subject_id = member;
  delete from public.notices n using public.jobs j where member in (j.customer_id, j.worker_id) and n.link = '/job/' || j.id;
  delete from public.notices where user_id = member or about = member;
  delete from private.referrals where friend_id = member;
  delete from public.notice_prefs where user_id = member;
  delete from private.push_tokens where user_id = member;
  delete from public.plans where customer_id = member;
  delete from public.favorites where member in (user_id, worker_id);
  delete from public.saved_things where user_id = member;
  delete from private.invite_codes where user_id = member;
  delete from public.addresses where user_id = member;
  delete from public.worker_licenses where worker_id = member;
  delete from public.verifications where user_id = member;
  delete from private.check_runs where user_id = member;
  delete from private.persons where user_id = member;
  delete from public.worker_profiles where user_id = member;
  delete from public.offer_templates where user_id = member;
  delete from public.expenses where user_id = member;
  delete from public.memberships where user_id = member;
  delete from public.blocks where member in (blocker_id, blocked_id);
  delete from public.job_invites where worker_id = member;
  delete from private.phones where user_id = member;
  delete from private.challenges where user_id = member;
  delete from private.shared_trips where member_id = member;
  delete from private.sensitive_grants where user_id = member;
  delete from private.outbox o using auth.users u where u.id = member and o.recipient in (u.email, '+' || u.phone);
  delete from private.rate_counts where bucket like '%' || member;
  update public.cards set fingerprint = 'erased:' || id, method_ref = 'erased:' || id, removed_at = coalesce(removed_at, now()), chosen = false,
    brand = 'card', last4 = '0000' where user_id = member;
  delete from private.payers where user_id = member;
  update private.payout_accounts set bank_last4 = null, bank_key = null where user_id = member;
  update public.profiles set display_name = null where user_id = member;
  update public.accounts set status = 'erased', adult_attested_at = null, closing_at = null where user_id = member;
  delete from auth.audit_log_entries where payload ->> 'actor_id' = member::text or payload #>> '{traits,user_id}' = member::text;
  delete from auth.identities where user_id = member;
  delete from auth.sessions where user_id = member;
  delete from auth.one_time_tokens where user_id = member;
  update auth.users set email = 'deleted-' || id || '@deleted.invalid', phone = null, email_change = '', phone_change = '',
    raw_user_meta_data = '{}', banned_until = '2999-01-01', last_sign_in_at = null where id = member;
  insert into private.audit_log (action, target) values ('erase', 'accounts:' || member);
  perform private.wake('erase');
end $$;

create function private.erase_due() returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid;
begin
  for m in select a.user_id from public.accounts a where a.closing_at < now() - make_interval(days => private.setting_int('deletion_wait_days'))
    and a.status <> 'erased' and not private.unsettled(a.user_id) limit 200 loop
    begin
      perform private.erase_member(m);
    exception when others then
      raise warning 'account % was not erased: %', m, sqlerrm;
    end;
  end loop;
  delete from private.erasures where done_at < now() - interval '30 days';
  delete from private.kept_out where at < now() - make_interval(days => private.setting_int('ban_memory_days'));
  if exists (select 1 from private.erasures where done_at is null and next_try_at <= now()) then perform private.wake('erase'); end if;
end $$;
select cron.schedule('erase-due', '23 * * * *', 'select private.erase_due()');

create function public.claim_erasures(sender_key text) returns table (id bigint, kind text, ref text)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_caller(sender_key);
  return query update private.erasures e set tries = e.tries + 1, next_try_at = now() + interval '10 minutes' * least(e.tries + 1, 100)
    where e.id in (select w.id from private.erasures w where w.done_at is null and w.next_try_at <= now() order by w.id limit 50 for update skip locked)
    returning e.id, e.kind, e.ref;
end $$;
create function public.finish_erasure(erasure bigint, problem text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare e private.erasures;
begin
  update private.erasures x set done_at = case when finish_erasure.problem is null then now() end, ref = case when x.kind = 'apple' and finish_erasure.problem is null then '' else x.ref end, problem = left(finish_erasure.problem, 200)
  where x.id = erasure returning * into e;
  if e.done_at is null and e.tries = 10 then
    insert into private.concerns (kind, detail) values ('erase_stuck', e.kind || ' ' || e.id || ': ' || e.problem);
  end if;
end $$;

-- A copy of what we hold about the person asking. Other people's names and words are left out, except messages sent to them.
create function public.my_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not private.signed_in_recently() then raise exception 'sign_in_again' using errcode = '42501'; end if;
  if not private.within_limit('export:' || me, 5, '1 day') then perform private.fail('too_many'); end if;
  return jsonb_build_object(
    'made_at', now(),
    'account', (select jsonb_build_object('email', u.email, 'phone', u.phone, 'joined', u.created_at, 'status', a.status,
        'said_18_or_older_at', a.adult_attested_at, 'terms', a.terms_version, 'terms_agreed_at', a.terms_accepted_at,
        'worker_agreement', a.work_terms_version, 'worker_agreement_agreed_at', a.work_terms_accepted_at, 'name', p.display_name)
      from auth.users u join public.accounts a on a.user_id = u.id join public.profiles p on p.user_id = u.id where u.id = me),
    'addresses', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id' - 'location'), '[]') from public.addresses x where x.user_id = me),
    'checks', (select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'status', x.status, 'reason', x.problem, 'ends', x.expires_at, 'updated', x.updated_at)), '[]')
      from public.verifications x where x.user_id = me),
    'licenses', (select coalesce(jsonb_agg(to_jsonb(x) - 'worker_id' - 'told_days'), '[]') from public.worker_licenses x where x.worker_id = me),
    'work_profile', (select to_jsonb(x) - 'user_id' - 'location' from public.worker_profiles x where x.user_id = me),
    'services', (select coalesce(jsonb_agg(to_jsonb(x) - 'worker_id' - 'qualified_until'), '[]') from public.worker_services x where x.worker_id = me),
    'hours', (select coalesce(jsonb_agg(to_jsonb(x) - 'worker_id' - 'id'), '[]') from public.worker_hours x where x.worker_id = me),
    'jobs', (select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'you_were', case when j.customer_id = me then 'customer' else 'worker' end,
        'title', j.title, 'state', j.state, 'price_cents', j.price_cents, 'created', j.created_at, 'starts', j.starts_at, 'completed', j.completed_at,
        'city', j.city, 'zip', j.zip) || case when j.customer_id = me then jsonb_build_object('details', j.details, 'answers', j.answers,
        'address', (select to_jsonb(a) - 'job_id' from public.job_addresses a where a.job_id = j.id)) else '{}' end), '[]')
      from public.jobs j where me in (j.customer_id, j.worker_id)),
    'offers', (select coalesce(jsonb_agg(to_jsonb(x) - 'worker_id'), '[]') from public.offers x where x.worker_id = me),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('job', m.job_id, 'from_you', m.sender_id = me, 'text', m.body, 'sent', m.sent_at) order by m.sent_at), '[]')
      from public.messages m join public.threads t on t.job_id = m.job_id and t.worker_id = m.worker_id where me in (t.customer_id, t.worker_id)),
    'reviews_you_wrote', (select coalesce(jsonb_agg(jsonb_build_object('job', x.job_id, 'stars', x.stars, 'text', x.body, 'written', x.written_at)), '[]') from public.reviews x where x.author_id = me),
    'reviews_about_you', (select coalesce(jsonb_agg(jsonb_build_object('stars', x.stars, 'text', x.body, 'shown', x.shown_at)), '[]') from public.reviews x where x.subject_id = me and x.shown_at is not null),
    'cards', (select coalesce(jsonb_agg(jsonb_build_object('brand', x.brand, 'last4', x.last4, 'added', x.added_at, 'removed', x.removed_at)), '[]') from public.cards x where x.user_id = me),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('job', x.job_id, 'kind', x.kind, 'cents', x.cents, 'fee_cents', x.fee_cents, 'state', x.state, 'paid', x.paid_at, 'refunded_cents', x.refunded_cents)), '[]')
      from public.payments x where x.customer_id = me),
    'earnings', (select coalesce(jsonb_agg(jsonb_build_object('job', x.job_id, 'kind', x.kind, 'gross_cents', x.gross_cents, 'commission_cents', x.commission_cents, 'net_cents', x.net_cents, 'earned', x.earned_at, 'sent', x.sent_at)), '[]')
      from public.earnings x where x.worker_id = me),
    'payouts', (select coalesce(jsonb_agg(jsonb_build_object('cents', x.cents, 'state', x.state, 'arrives', x.arrives_on)), '[]') from public.payouts x where x.worker_id = me),
    'expenses', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id'), '[]') from public.expenses x where x.user_id = me),
    'offer_templates', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id'), '[]') from public.offer_templates x where x.user_id = me),
    'membership', (select to_jsonb(x) - 'user_id' from public.memberships x where x.user_id = me),
    'reports_you_sent', (select coalesce(jsonb_agg(jsonb_build_object('about', x.about, 'kind', x.kind, 'note', x.note, 'sent', x.at)), '[]') from public.reports x where x.reporter_id = me),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'job', x.job_id, 'kind', x.kind, 'video', x.video, 'added', x.added_at)), '[]') from public.job_photos x where x.added_by = me),
    'extras_you_asked_for', (select coalesce(jsonb_agg(jsonb_build_object('job', x.job_id, 'title', x.title, 'reason', x.reason, 'cents', x.cents, 'state', x.state, 'asked', x.asked_at)), '[]') from public.change_orders x where x.worker_id = me),
    'what_you_did_on_jobs', (select coalesce(jsonb_agg(jsonb_build_object('job', x.job_id, 'action', x.action, 'reason', x.reason, 'note', x.note, 'at', x.at) order by x.id), '[]') from public.job_events x where x.actor_id = me),
    'invites', (select coalesce(jsonb_agg(x.job_id), '[]') from public.job_invites x where x.worker_id = me),
    'refunds', (select coalesce(jsonb_agg(jsonb_build_object('cents', x.cents, 'state', x.state, 'at', x.at)), '[]') from public.refunds x where x.customer_id = me),
    'you_owe_cents', private.still_owed(me),
    'phones_you_used', (select coalesce(jsonb_agg(jsonb_build_object('platform', x.platform, 'confirmed', x.proved_at)), '[]') from private.phones x where x.user_id = me),
    'plans', (select coalesce(jsonb_agg(to_jsonb(x) - 'customer_id' - 'sent_hash' - 'asked_id' - 'worker_id'), '[]') from public.plans x where x.customer_id = me),
    'people_you_saved', (select coalesce(jsonb_agg(p.display_name), '[]') from public.favorites x join public.profiles p on p.user_id = x.worker_id where x.user_id = me),
    'vehicles_and_pets', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id'), '[]') from public.saved_things x where x.user_id = me),
    'notifications', (select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'text', x.body, 'at', x.at) order by x.at), '[]') from public.notices x where x.user_id = me),
    'notification_choices', (select to_jsonb(x) - 'user_id' from public.notice_prefs x where x.user_id = me),
    'plans_you_work_on', (select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'price_cents', x.price_cents, 'agreed', x.worker_id = me, 'state', x.state)), '[]') from public.plans x where me in (x.worker_id, x.asked_id)),
    'invite_code', (select x.code from private.invite_codes x where x.user_id = me),
    'someone_invited_you', exists (select 1 from private.referrals x where x.friend_id = me),
    'phones_with_notifications', (select coalesce(jsonb_agg(jsonb_build_object('platform', x.platform, 'last_seen', x.seen_at)), '[]') from private.push_tokens x where x.user_id = me),
    'neighbors_you_invited', (select count(*) from private.referrals x where x.by_id = me),
    'rewards', (select coalesce(jsonb_agg(jsonb_build_object('cents', x.cents, 'sent', x.sent_at)), '[]') from public.rewards x where x.member_id = me),
    'jobs_you_shared', (select coalesce(jsonb_agg(x.job_id), '[]') from private.shared_trips x where x.member_id = me),
    'people_you_blocked', (select count(*) from public.blocks x where x.blocker_id = me)
  );
end $$;

grant execute on function public.may_start_check, public.may_pay_for_check, public.new_challenge, public.report, public.share_job, public.stop_sharing,
  public.sharing, public.close_account, public.keep_account, public.my_data to authenticated;
grant execute on function public.start_check, public.find_check, public.my_open_check, public.note_check, public.take_challenge, public.find_phone,
  public.note_phone, public.refuse_photo, public.claim_erasures, public.finish_erasure to service_role;
-- The only door for someone without an account: it needs a link nobody can guess.
grant execute on function public.shared_trip to anon, authenticated;
