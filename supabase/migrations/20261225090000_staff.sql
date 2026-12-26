-- What staff see and do. Every function checks the role and the second factor, and every change and every look at a person is written down.

create trigger audit after insert or update or delete on public.services for each row execute function private.audit('id');
create trigger audit after insert or update or delete on public.categories for each row execute function private.audit('id');

create function private.note_down(me uuid, did text, target text, about jsonb default null) returns void
language sql security definer set search_path = '' as $$
  insert into private.audit_log (actor, action, target, after) values (me, did, note_down.target, about)
$$;
create function private.need_reason(why text) returns void
language plpgsql set search_path = '' as $$
begin
  if length(trim(coalesce(why, ''))) < 10 then raise exception 'reason_required' using errcode = 'P0001'; end if;
end $$;
-- Nobody decides about themselves, or about a job they are part of.
create function private.not_about_me(me uuid, variadic members uuid[]) returns void
language plpgsql set search_path = '' as $$
begin
  if me = any (members) then perform private.fail('about_you'); end if;
end $$;
-- Any role will do. For things everyone on the team needs.
create function private.any_staff() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.second_factor() or not exists (select 1 from private.staff s where s.user_id = auth.uid()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return auth.uid();
end $$;
create function private.is_staff(needed text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.second_factor()
    and exists (select 1 from private.staff s where s.user_id = auth.uid() and s.role in (needed, 'owner'))
$$;

-- The one thing the console asks before the second factor: whether this person is staff at all.
create function public.my_staff_roles() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.role order by s.role), '{}') from private.staff s where s.user_id = auth.uid()
$$;

create function private.person(member uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.user_id, 'name', p.display_name, 'status', a.status)
  from public.accounts a join public.profiles p on p.user_id = a.user_id where a.user_id = member
$$;

-- Home ---------------------------------------------------------------------------------------------

create function public.staff_home(days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz := now() - make_interval(days => least(greatest(days, 1), 365));
begin
  perform private.any_staff();
  return jsonb_build_object(
    'waiting', jsonb_build_object(
      'concerns', (select count(*) from private.concerns c where c.closed_at is null),
      'urgent', (select count(*) from private.concerns c where c.closed_at is null and c.urgent),
      'held_jobs', (select count(*) from public.jobs j where j.state = 'held'),
      'disputes', (select count(*) from public.jobs j where j.state = 'disputed'),
      'checks', (select count(*) from public.verifications v where v.status = 'review'),
      'licenses', (select count(*) from public.worker_licenses l where l.status = 'pending'),
      'rules', (select count(*) from public.license_rules r where r.status = 'unconfirmed'),
      'approvals', (select count(*) from private.approvals a where a.state = 'waiting'),
      'stuck_money', (select count(*) from private.money_ops o where o.state = 'stuck') + (select count(*) from public.refunds r where r.state = 'failed')),
    'numbers', jsonb_build_object(
      'joined', (select count(*) from public.accounts a where a.created_at > since),
      'live_workers', (select count(*) from public.worker_profiles w where w.status = 'active'),
      'posted', (select count(*) from public.jobs j where j.created_at > since and j.state <> 'draft'),
      'booked', (select count(*) from public.jobs j where j.booked_at > since),
      'completed', (select count(*) from public.jobs j where j.completed_at > since and j.state = 'completed'),
      'disputed', (select count(distinct e.job_id) from public.job_events e where e.at > since and e.action like 'dispute%'),
      'paid_cents', (select coalesce(sum(p.cents), 0) from public.payments p where p.paid_at > since),
      'refunded_cents', (select coalesce(sum(r.cents), 0) from public.refunds r where r.at > since and r.state = 'sent'),
      'revenue_cents', (select coalesce(-sum(e.cents), 0) from private.ledger_entries e join private.ledger_txns t on t.id = e.txn_id
        where t.at > since and e.account in ('commission', 'customer_fees')),
      'hours_to_first_offer', (select round(avg(extract(epoch from f.first - j.created_at)) / 3600, 1) from public.jobs j
        join lateral (select min(o.sent_at) as first from public.offers o where o.job_id = j.id) f on f.first is not null where j.created_at > since)),
    'by_day', (with posted as (select j.created_at::date as day, count(*) as n from public.jobs j where j.created_at >= date_trunc('day', since) and j.state <> 'draft' group by 1),
        completed as (select j.completed_at::date as day, count(*) as n from public.jobs j where j.completed_at >= date_trunc('day', since) and j.state = 'completed' group by 1)
      select jsonb_agg(jsonb_build_object('day', d::date, 'posted', coalesce(p.n, 0), 'completed', coalesce(c.n, 0)) order by d)
      from generate_series(date_trunc('day', since) + interval '1 day', date_trunc('day', now()), interval '1 day') d
      left join posted p on p.day = d::date left join completed c on c.day = d::date),
    'last_reconciled', (select jsonb_build_object('day', r.day, 'matched', r.matched, 'problems', r.problems) from private.reconciliations r order by r.day desc limit 1));
end $$;

-- Things to look at ----------------------------------------------------------------------------------

create function public.staff_concerns(closed boolean default false, max_results int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
-- What people wrote is for those who deal with people. Finance sees that there is a concern, and about what.
declare reads boolean := private.is_staff('trust') or private.is_staff('support');
begin
  perform private.any_staff();
  return (select coalesce(jsonb_agg(x.r), '[]') from (
    select jsonb_build_object('id', c.id, 'at', c.at, 'kind', c.kind, 'urgent', c.urgent, 'detail', case when reads then c.detail end, 'member', private.person(c.member_id),
      'job', c.job_id, 'job_title', (select j.title from public.jobs j where j.id = c.job_id), 'item', c.item, 'closed_at', c.closed_at,
      'video', exists (select 1 from public.job_photos p where p.video and p.id in (c.item, (select r.item from public.reports r where r.id = c.item and r.about = 'photo'))),
      'closed_by', (select p.display_name from public.profiles p where p.user_id = c.closed_by), 'note', c.note,
      'report', case when c.kind = 'report' then (select jsonb_build_object('kind', r.kind, 'about', r.about, 'item', r.item, 'note', case when reads then r.note end, 'from', private.person(r.reporter_id),
        'said', case when reads then r.said end,
        'photo', case when r.about = 'photo' and exists (select 1 from public.job_photos p where p.id = r.item) then r.item end) from public.reports r where r.id = c.item) end) as r
    from private.concerns c where (c.closed_at is not null) = closed
    order by c.urgent desc, case when closed then c.closed_at end desc, c.at limit least(greatest(max_results, 1), 200)) x);
end $$;
create function public.close_concern(concern bigint, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.any_staff();
  c private.concerns;
begin
  perform private.need_reason(note);
  update private.concerns x set closed_at = now(), closed_by = me, note = trim(close_concern.note) where x.id = concern and x.closed_at is null returning * into c;
  if c.id is null or c.kind = 'review_words' then perform private.fail('not_possible_now'); end if;
  perform private.not_about_me(me, c.member_id);
  if c.kind = 'report' then update public.reports r set closed_at = now() where r.id = c.item; end if;
  perform private.note_down(me, 'close_concern', 'concerns:' || concern, jsonb_build_object('kind', c.kind, 'note', note));
end $$;

-- People -------------------------------------------------------------------------------------------

-- The name or an exact email or ID. Looking someone up shows only their name and status.
create function public.staff_find_members(query text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.any_staff();
begin
  if length(trim(query)) < 2 then return '[]'; end if;
  -- An email or an ID finds one person, so that is written down.
  insert into private.audit_log (actor, action, target) select me, 'find_member', 'accounts:' || u.id from auth.users u
  where lower(u.email) = lower(trim(query)) or u.id::text = trim(query);
  return (select coalesce(jsonb_agg(private.person(m.user_id) || jsonb_build_object('worker', m.worker, 'joined', m.joined_on)), '[]') from (
    select p.user_id, p.joined_on, exists (select 1 from public.worker_profiles w where w.user_id = p.user_id) as worker
    from public.profiles p join auth.users u on u.id = p.user_id
    where p.display_name ilike '%' || replace(replace(trim(query), '\', '\\'), '%', '\%') || '%' or lower(u.email) = lower(trim(query)) or p.user_id::text = trim(query)
    order by p.display_name limit 50) m);
end $$;

create function public.staff_member(member uuid, reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.any_staff();
begin
  perform private.need_reason(reason);
  if private.person(member) is null then perform private.fail('not_found'); end if;
  perform private.note_down(me, 'read_member', 'accounts:' || member, jsonb_build_object('reason', trim(reason)));
  return private.person(member) || (select jsonb_build_object('email', u.email, 'phone', u.phone, 'joined', a.created_at, 'closing_at', a.closing_at,
      'terms', a.terms_version, 'work_terms', a.work_terms_version) from auth.users u join public.accounts a on a.user_id = u.id where u.id = member)
    || jsonb_build_object(
    'checks', (select coalesce(jsonb_agg(to_jsonb(v) - 'user_id' - 'provider_ref' - 'told_days'), '[]') from public.verifications v where v.user_id = member),
    'licenses', (select coalesce(jsonb_agg(to_jsonb(l) - 'worker_id' - 'told_days'), '[]') from public.worker_licenses l where l.worker_id = member),
    'worker', (select jsonb_build_object('status', w.status, 'about', w.about, 'state', w.state, 'zip', w.zip,
      'services', (select count(*) from public.worker_services s where s.worker_id = member)) from public.worker_profiles w where w.user_id = member),
    'jobs', (select coalesce(jsonb_agg(x.r), '[]') from (select jsonb_build_object('id', j.id, 'title', j.title, 'state', j.state, 'price_cents', j.price_cents,
      'as', case when j.customer_id = member then 'customer' else 'worker' end, 'created_at', j.created_at) as r
      from public.jobs j where member in (j.customer_id, j.worker_id) order by j.created_at desc limit 50) x),
    'concerns', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'at', c.at, 'kind', c.kind, 'detail', case when private.is_staff('trust') or private.is_staff('support') then c.detail end, 'closed_at', c.closed_at, 'note', c.note) order by c.at desc), '[]')
      from private.concerns c where c.member_id = member),
    'blocked_by', (select count(*) from public.blocks b where b.blocked_id = member),
    'owes_cents', private.balance('worker_owes', member),
    'actions', (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action, 'by', (select p.display_name from public.profiles p where p.user_id = l.actor), 'about', l.after) order by l.at desc), '[]')
      from private.audit_log l where l.target = 'accounts:' || member and l.action <> 'read_member'));
end $$;

create function public.suspend_member(member uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff('trust');
begin
  perform private.need_reason(note);
  -- An owner takes someone off the team first.
  if exists (select 1 from private.staff s where s.user_id = member) then perform private.fail('staff_account'); end if;
  perform private.not_about_me(me, member);
  perform private.stop_member(member, me, trim(note));
end $$;
create function public.restore_member(member uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff('trust');
begin
  perform private.need_reason(note);
  perform private.not_about_me(me, member);
  if exists (select 1 from public.verifications v where v.user_id = member and v.problem = 'under_18') then perform private.fail('under_18'); end if;
  update public.accounts a set status = case when a.closing_at is null then 'active' else 'closing' end where a.user_id = member and a.status = 'suspended';
  if not found then perform private.fail('not_possible_now'); end if;
  perform private.note_down(me, 'restore', 'accounts:' || member, jsonb_build_object('note', trim(note)));
  perform private.mail(member, 'Your account is back', 'We looked again and your account is active. If you work, open Work and go live when you''re ready.');
end $$;

-- Checks and licenses --------------------------------------------------------------------------------

create function public.staff_checks() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('trust');
  return (select coalesce(jsonb_agg(jsonb_build_object('member', private.person(v.user_id), 'kind', v.kind, 'problem', v.problem, 'at', v.updated_at,
      -- The report itself is read on the provider's own site. Nothing in it comes here.
      'ref', (select coalesce(r.report_ref, r.ref) from private.check_runs r where r.user_id = v.user_id and r.kind = v.kind order by r.started_at desc limit 1),
      'id_ref', case when v.kind = 'background' then (select r.ref from private.check_runs r where r.user_id = v.user_id and r.kind = 'identity' and r.state = 'passed' order by r.started_at desc limit 1) end,
      'same_person', (select jsonb_agg(private.person(o.user_id)) from private.persons o where v.kind = 'identity' and o.user_id <> v.user_id
        and c.detail like '%' || o.user_id::text || '%')) order by v.updated_at), '[]')
    from public.verifications v
    left join lateral (select x.detail from private.concerns x where x.member_id = v.user_id and x.kind = 'same_person' order by x.at desc limit 1) c on true
    where v.status = 'review');
end $$;
-- Whether the person at the provider is this member. What a background report says is settled with the company that ran it, which sends the notices the law asks for.
create function public.decide_check(member uuid, of_kind text, pass boolean, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('trust');
  run private.check_runs;
begin
  perform private.need_reason(note);
  perform private.not_about_me(me, member);
  update public.verifications v set status = case when pass then 'passed' else 'failed' end, problem = case when pass then null else 'not_confirmed' end,
    recheck_by = null, updated_at = now() where v.user_id = member and v.kind = of_kind and v.status = 'review' and (of_kind = 'identity' or v.problem = 'unsure');
  if not found then perform private.fail('not_possible_now'); end if;
  update private.check_runs r set state = case when pass then 'passed' else 'failed' end, passed_at = case when pass then coalesce(r.passed_at, now()) end
  where r.user_id = member and r.kind = of_kind and r.state = 'review' returning * into run;
  if pass and of_kind = 'background' then
    update public.verifications v set expires_at = run.passed_at + make_interval(days => private.setting_int('background_valid_days')), told_days = null
    where v.user_id = member and v.kind = 'background';
  elsif pass and run.person_key is not null then
    -- The next face check compares with this person.
    insert into private.persons values (member, run.person_key) on conflict (user_id) do update set person_key = excluded.person_key;
  end if;
  perform private.note_down(me, 'decide_check', 'accounts:' || member, jsonb_build_object('kind', of_kind, 'pass', pass, 'note', trim(note)));
  perform private.mail(member, case of_kind when 'identity' then 'Your ID check' else 'Your background check' end,
    case when pass and of_kind = 'identity' then 'We checked your ID. You can now offer everyday jobs.'
    when pass then 'Your background check is done. You can now offer work in people''s homes and with their pets.'
    else 'We could not confirm that the check was about you. You can try again in the app, under Work.' end);
  perform private.ping(member, 'checks', null);
end $$;

create function public.staff_licenses(of_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('trust');
  return (select coalesce(jsonb_agg(x.r), '[]') from (select jsonb_build_object('id', l.id, 'member', private.person(l.worker_id), 'trade', l.trade, 'state', l.state, 'number', l.number,
      'expires_on', l.expires_on, 'status', l.status, 'problem', l.problem, 'added_at', l.added_at,
      'also_held_by', (select jsonb_agg(private.person(o.worker_id)) from public.worker_licenses o where o.worker_id <> l.worker_id and o.state = l.state and o.trade = l.trade
        and regexp_replace(lower(o.number), '[^a-z0-9]', '', 'g') = regexp_replace(lower(l.number), '[^a-z0-9]', '', 'g')),
      'rules', (select coalesce(jsonb_agg(jsonb_build_object('name', r.license_name, 'url', r.source_url, 'status', r.status)), '[]')
        from public.license_rules r where r.state = l.state and r.trade = l.trade)) as r
    from public.worker_licenses l where l.status = of_status order by l.added_at limit 200) x);
end $$;
create function public.decide_license(license uuid, approve boolean, problem text, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('trust');
  l public.worker_licenses;
begin
  perform private.need_reason(note);
  if approve = (problem is not null) then perform private.fail('reason_required'); end if;
  perform private.not_about_me(me, (select x.worker_id from public.worker_licenses x where x.id = license));
  if approve and exists (select 1 from public.worker_licenses x where x.id = license and x.expires_on < current_date) then perform private.fail('expired'); end if;
  update public.worker_licenses x set status = case when approve then 'approved' else 'rejected' end, problem = decide_license.problem
  where x.id = license returning * into l;
  if l.id is null then perform private.fail('not_found'); end if;
  perform private.note_down(me, 'decide_license', 'accounts:' || l.worker_id,
    jsonb_build_object('license', license, 'trade', l.trade, 'state', l.state, 'approve', approve, 'problem', problem, 'note', trim(note)));
  perform private.mail(l.worker_id, 'Your ' || l.state || ' ' || l.trade || ' license', case when approve then 'We checked your license. Jobs that need it are open to you.'
    else 'We could not approve your license. Open the app and go to Work to see why.' end);
  perform private.ping(l.worker_id, 'checks', null);
end $$;

create function public.staff_rules(in_state text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('trust');
  return jsonb_build_object(
    'trades', (select coalesce(jsonb_agg(distinct s.trade), '[]') from public.services s where s.trade is not null),
    'rules', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('reviewer', (select p.display_name from public.profiles p where p.user_id = r.reviewed_by)) order by r.state, r.trade), '[]')
      from public.license_rules r where in_state is null or r.state = in_state));
end $$;
create function public.save_rule(in_state text, of_trade text, service text, required boolean, name text, url text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare made bigint;
begin
  perform private.require_staff('trust');
  if not exists (select 1 from public.services s where s.trade = of_trade) then perform private.fail('not_found'); end if;
  insert into public.license_rules (state, trade, service_id, license_required, license_name, source_url, status)
  values (in_state, of_trade, service, required, nullif(trim(name), ''), trim(url), 'unconfirmed') returning id into made;
  return made;
end $$;
-- Approving says a person opened the official page and it says what this row says.
create function public.decide_rule(rule bigint, approve boolean, read_source boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff('trust');
begin
  if approve and not read_source then perform private.fail('read_source_first'); end if;
  if approve then
    update public.license_rules o set status = 'rejected', reviewed_by = me, reviewed_at = now() from public.license_rules r
    where r.id = rule and o.id <> r.id and o.status = 'approved' and o.state = r.state and o.trade = r.trade and o.service_id is not distinct from r.service_id;
  end if;
  update public.license_rules r set status = case when approve then 'approved' else 'rejected' end, reviewed_by = me, reviewed_at = now() where r.id = rule;
  if not found then perform private.fail('not_found'); end if;
end $$;

-- Jobs ---------------------------------------------------------------------------------------------

create function public.staff_jobs(of_state text default null, query text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.any_staff();
  return (select coalesce(jsonb_agg(x.r), '[]') from (
    select jsonb_build_object('id', j.id, 'title', j.title, 'state', j.state, 'held_for', j.held_for, 'tier', j.tier, 'trade', j.trade, 'service', j.service_id,
      'price_cents', j.price_cents, 'city', j.city, 'in_state', j.in_state, 'since', j.state_since, 'latest', j.latest,
      'customer', private.person(j.customer_id), 'worker', private.person(j.worker_id),
      -- A held job is judged on its words, so they are part of the list.
      'words', case when j.state = 'held' and private.is_staff('trust') then concat_ws(' / ', nullif(j.details, ''), nullif(private.typed_answers(j.service_id, j.answers), '')) end) as r
    from public.jobs j where j.state <> 'draft' and (of_state is null or j.state = of_state)
      and (query is null or j.id::text = trim(query) or j.title ilike '%' || replace(replace(trim(query), '\', '\\'), '%', '\%') || '%')
    order by case when of_state in ('held', 'disputed') then j.state_since end, j.created_at desc limit 100) x);
end $$;
create function public.staff_job(job uuid, reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.any_staff();
begin
  perform private.need_reason(reason);
  if not exists (select 1 from public.jobs j where j.id = job) then perform private.fail('not_found'); end if;
  perform private.note_down(me, 'read_job', 'jobs:' || job, jsonb_build_object('reason', trim(reason)));
  return (select to_jsonb(j) - 'point' - 'sent_hash' - 'customer_id' - 'worker_id' || jsonb_build_object('customer', private.person(j.customer_id), 'worker', private.person(j.worker_id))
      from public.jobs j where j.id = job) || jsonb_build_object(
    'events', (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'action', e.action, 'actor', e.actor, 'reason', e.reason, 'note', e.note) order by e.id), '[]') from public.job_events e where e.job_id = job),
    -- What people wrote to each other is for those who deal with people, not with money.
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'at', m.sent_at, 'from', (select p.display_name from public.profiles p where p.user_id = m.sender_id), 'text', m.body, 'flag', m.flag) order by m.sent_at), '[]')
      from public.messages m where m.job_id = job and (private.is_staff('trust') or private.is_staff('support'))),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('about', private.person(r.subject_id), 'from', private.person(r.author_id), 'stars', r.stars, 'words', r.body, 'shown_at', r.shown_at)), '[]') from public.reviews r where r.job_id = job),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'held', p.held, 'video', p.video) order by p.added_at), '[]') from public.job_photos p where p.job_id = job and (p.ready or p.held)),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'part', (select x.title from public.job_parts x where x.id = p.part_id), 'cents', p.cents,
        'state', p.state, 'refunded_cents', p.refunded_cents, 'bank_dispute', p.bank_dispute, 'problem', p.problem, 'paid_at', p.paid_at,
        'refunds', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'cents', r.cents, 'state', r.state, 'at', r.at)), '[]') from public.refunds r where r.payment_id = p.id),
        'earning', (select jsonb_build_object('net_cents', e.net_cents, 'state', e.state, 'available_at', e.available_at) from public.earnings e where e.payment_id = p.id)) order by p.created_at), '[]')
      from public.payments p where p.job_id = job),
    'waiting', (select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'cents', a.cents)) from private.approvals a where a.state = 'waiting'
      and (a.target = job or a.target in (select p.id from public.payments p where p.job_id = job))));
end $$;

-- Photos waiting for a person. Shown means the people on the job see it; anything else is erased.
create function public.decide_photo(photo uuid, show boolean, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('trust');
  p public.job_photos;
begin
  perform private.need_reason(note);
  select * into p from public.job_photos x where x.id = photo for update;
  if p.id is null then perform private.fail('not_found'); end if;
  perform private.not_about_me(me, p.added_by);
  update private.concerns c set closed_at = now(), closed_by = me, note = trim(decide_photo.note) where c.kind = 'photo_check' and c.item = photo and c.closed_at is null;
  if show then
    update public.job_photos x set ready = true, held = false where x.id = photo;
  else
    delete from public.job_photos x where x.id = photo;
    insert into private.erasures (kind, ref) values ('photo', photo::text);
    perform private.wake('erase');
  end if;
  perform private.note_down(me, 'decide_photo', 'jobs:' || p.job_id, jsonb_build_object('photo', photo, 'show', show, 'note', trim(note)));
  perform private.ping(j.customer_id, 'photo', j.id), private.ping(j.worker_id, 'photo', j.id) from public.jobs j where j.id = p.job_id;
end $$;
-- A concern about a photo that is gone has nothing left to decide.
create function private.photo_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.concerns c set closed_at = now(), note = 'The photo was erased' where c.kind = 'photo_check' and c.item = old.id and c.closed_at is null;
  return null;
end $$;
create trigger photo_gone after delete on public.job_photos for each row execute function private.photo_gone();

-- Staff open a photo that waits for a decision, or those of a job they opened in the last hour, which was written down with a reason.
create function private.may_open_photo(photo text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.job_photos p where p.id::text = left(photo, 36) and (
    (private.is_staff('trust') and (p.held or exists (select 1 from public.reports r where r.about = 'photo' and r.item = p.id and r.closed_at is null)))
    or ((private.is_staff('trust') or private.is_staff('support')) and exists (select 1 from private.audit_log l
      where l.target = 'jobs:' || p.job_id and l.action = 'read_job' and l.actor = auth.uid() and l.at > now() - interval '1 hour'))))
$$;
create policy "staff open photos they have to judge" on storage.objects for select to authenticated
  using (bucket_id = 'job-photos' and private.may_open_photo(name));

-- A review goes only for breaking the content rules, never for being negative.
create function public.remove_review(job uuid, about uuid, rule text, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('trust');
  was public.reviews;
begin
  perform private.need_reason(note);
  if rule is null or rule not in ('threat', 'hate', 'private_details', 'sexual', 'not_this_job') then perform private.fail('reason_required'); end if;
  select * into was from public.reviews r where r.job_id = job and r.subject_id = about for update;
  if was.job_id is null then perform private.fail('not_found'); end if;
  perform private.not_about_me(me, was.author_id, was.subject_id);
  -- The words go. The stars stay, so taking words down can never lift someone's score.
  update public.reviews r set body = '' where r.job_id = job and r.subject_id = about;
  insert into private.audit_log (actor, action, target, before, after) values (me, 'remove_review', 'jobs:' || job, jsonb_build_object('stars', was.stars, 'body', was.body),
    jsonb_build_object('rule', rule, 'note', trim(note)));
end $$;

-- A review whose words matched the rules for threats. Showing them is the rule; the stars counted from the start.
create function public.decide_review(job uuid, author uuid, show boolean, note text, rule text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('trust');
  h private.held_reviews;
begin
  perform private.need_reason(note);
  -- The same rules as for taking words down later. That it is a bad review is not one of them.
  if not show and (rule is null or rule not in ('threat', 'hate', 'private_details', 'sexual', 'not_this_job')) then perform private.fail('reason_required'); end if;
  delete from private.held_reviews x where x.job_id = job and x.author_id = author returning * into h;
  if h.job_id is null then perform private.fail('not_found'); end if;
  perform private.not_about_me(me, r.author_id, r.subject_id) from public.reviews r where r.job_id = job and r.author_id = author;
  if show then update public.reviews r set body = h.body where r.job_id = job and r.author_id = author; end if;
  update private.concerns c set closed_at = now(), closed_by = me, note = trim(decide_review.note)
  where c.kind = 'review_words' and c.job_id = job and c.item = author and c.closed_at is null;
  perform private.note_down(me, 'decide_review', 'jobs:' || job, jsonb_build_object('show', show, 'rule', rule, 'note', trim(note)));
end $$;

-- A job that should never have been up. One that is booked is cancelled by suspending someone or by the people on it.
create function public.take_down_job(job uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('trust');
  j public.jobs;
begin
  perform private.need_reason(note);
  select * into j from public.jobs x where x.id = job for update;
  if j.id is null or j.state <> 'open' then perform private.fail('not_possible_now'); end if;
  perform private.not_about_me(me, j.customer_id);
  perform private.move_job(job, 'withdraw', 'admin', me);
  perform private.note_down(me, 'take_down_job', 'jobs:' || job, jsonb_build_object('note', trim(note)));
  perform private.mail(j.customer_id, 'We took down a job you posted', 'It asked for something we do not allow. To ask about this, reply to this email.');
end $$;

-- What a member wrote about themselves, or one message. The report keeps the words it was about.
create function public.take_down_words(what text, id uuid, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('trust');
  whose uuid;
begin
  perform private.need_reason(note);
  if what = 'message' then
    update public.messages m set body = 'Removed by our team', flag = null where m.id = take_down_words.id returning m.sender_id into whose;
    update public.threads t set last_body = 'Removed by our team' from public.messages m where m.id = take_down_words.id and t.job_id = m.job_id and t.worker_id = m.worker_id
      and not exists (select 1 from public.messages n where n.job_id = m.job_id and n.worker_id = m.worker_id and n.sent_at > m.sent_at);
  elsif what = 'about' then
    update public.worker_profiles w set about = null where w.user_id = take_down_words.id returning w.user_id into whose;
  elsif what = 'name' then
    -- They pick a new one before they can do anything else.
    update public.profiles p set display_name = null where p.user_id = take_down_words.id returning p.user_id into whose;
  end if;
  if whose is null then perform private.fail('not_found'); end if;
  perform private.not_about_me(me, whose);
  perform private.note_down(me, 'take_down_words', 'accounts:' || whose, jsonb_build_object('what', what, 'id', take_down_words.id, 'note', trim(note)));
  perform private.mail(whose, 'We took down something you wrote', 'Your ' || case what when 'message' then 'message' when 'about' then 'description' else 'name' end
    || ' broke our rules, so we removed it. To ask about this, reply to this email.');
  perform private.ping(whose, 'account', null);
end $$;

-- Money ----------------------------------------------------------------------------------------------

create function public.staff_money() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('finance');
  return jsonb_build_object(
    'approvals', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'cents', a.cents, 'note', a.note, 'at', a.asked_at, 'by', private.person(a.asked_by),
        'mine', a.asked_by = auth.uid(), 'job', case a.kind when 'dispute' then a.target else (select p.job_id from public.payments p where p.id = a.target) end) order by a.asked_at), '[]')
      from private.approvals a where a.state = 'waiting'),
    'stuck', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'cents', o.cents, 'problem', o.problem, 'at', o.created_at,
        'job', coalesce(p.job_id, e.job_id)) order by o.created_at), '[]') from private.money_ops o
      left join public.payments p on p.id = o.payment_id left join public.earnings e on e.id = o.earning_id where o.state = 'stuck'),
    'failed_refunds', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'cents', r.cents, 'at', r.at, 'job', p.job_id, 'customer', private.person(r.customer_id))), '[]')
      from public.refunds r join public.payments p on p.id = r.payment_id where r.state = 'failed'),
    'balances', (select coalesce(jsonb_object_agg(x.account, x.cents), '{}') from (select e.account, sum(e.cents) as cents from private.ledger_entries e group by 1) x),
    'days', (select coalesce(jsonb_agg(to_jsonb(d) order by d.day desc), '[]') from (select * from private.reconciliations r order by r.day desc limit 14) d));
end $$;

-- Settings, switches, catalog, words ---------------------------------------------------------------------

create function public.staff_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('finance');
  return jsonb_build_object('settings', (select jsonb_agg(to_jsonb(s) order by s.key) from public.settings s),
    'flags', (select coalesce(jsonb_agg(to_jsonb(f) order by f.key, f.state nulls first, f.zip nulls first), '[]') from public.feature_flags f),
    'switches', (select jsonb_agg(distinct x.k) from (select f.key as k from public.feature_flags f union select c.id from public.categories c
      union select s.gate from public.services s where s.gate is not null) x));
end $$;
create function public.save_setting(name text, now_is text) returns void
language plpgsql security definer set search_path = '' as $$
declare was public.settings;
begin
  -- The one who sends refunds does not also decide which ones need a second person.
  perform private.require_staff(case when name in ('second_approver_cents', 'referral_reward_cents', 'referral_most') then 'owner' else 'finance' end);
  select * into was from public.settings s where s.key = name for update;
  if was.key is null then perform private.fail('not_found'); end if;
  if jsonb_typeof(was.value) = 'number' then
    if now_is !~ '^[0-9]{1,9}$' or (name like '%\_bps' and now_is::int > 10000) or (name like '%\_percent' and now_is::int > 100) then perform private.fail('bad_value'); end if;
    update public.settings s set value = to_jsonb(now_is::int) where s.key = name;
  else
    if length(trim(coalesce(now_is, ''))) not between 1 and 100 then perform private.fail('bad_value'); end if;
    update public.settings s set value = to_jsonb(trim(now_is)) where s.key = name;
  end if;
end $$;
-- on_now null takes the row away, so the wider rule applies again.
create function public.save_flag(name text, in_state text, in_zip text, on_now boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare place text[];
begin
  perform private.require_staff('owner');
  if in_zip is not null then
    select p.states into place from private.zip_place(in_zip) p;
    if place is null then perform private.fail('bad_value'); end if;
    in_state := coalesce(in_state, place[1]);
    if not in_state = any (place) then perform private.fail('zip_not_in_state'); end if;
  end if;
  delete from public.feature_flags f where f.key = name and f.state is not distinct from in_state and f.zip is not distinct from in_zip;
  if on_now is not null then insert into public.feature_flags (key, state, zip, enabled) values (name, in_state, in_zip, on_now); end if;
end $$;

create function public.staff_catalog(query text default null, category text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.any_staff();
  return jsonb_build_object('categories', (select jsonb_agg(to_jsonb(c) || jsonb_build_object('services', (select count(*) from public.services s where s.category_id = c.id)) order by c.position) from public.categories c),
    'services', (select coalesce(jsonb_agg(x.r), '[]') from (select to_jsonb(s) - 'words' as r from public.services s
      where (category is null or s.category_id = category) and (query is null or s.id = query or s.name ilike '%' || trim(query) || '%') and (category is not null or query is not null)
      order by s.name limit 200) x));
end $$;
-- fields holds the parts of a service. The console checks the questions before it sends them, and the table checks the rest.
create function public.save_service(service text, fields jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  list record;
  was public.services;
begin
  perform private.require_staff('trust');
  select * into was from public.services x where x.id = service for update;
  -- Making work easier to get into is the owner's decision.
  if (fields ->> 'tier')::int < coalesce(was.tier, private.words_tier(concat_ws(' . ', fields ->> 'name', fields ->> 'synonyms')), 0)
    or was.gate is distinct from nullif(fields ->> 'gate', '') and was.gate is not null
    or was.trade is distinct from nullif(fields ->> 'trade', '') and was.trade is not null
    or (was.tier >= 3 and was.category_id <> fields ->> 'category_id') then
    perform private.require_staff('owner');
  end if;
  if service !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or jsonb_typeof(fields -> 'questions') <> 'array' then perform private.fail('bad_value'); end if;
  select array(select jsonb_array_elements_text(fields -> 'synonyms')) as synonyms, array(select jsonb_array_elements_text(fields -> 'pricing')) as pricing,
    array(select jsonb_array_elements_text(fields -> 'photos')) as photos into list;
  insert into public.services as s (id, category_id, name, synonyms, tier, trade, gate, pricing, questions, photos, enabled)
  values (service, fields ->> 'category_id', trim(fields ->> 'name'), list.synonyms, (fields ->> 'tier')::int, nullif(fields ->> 'trade', ''), nullif(fields ->> 'gate', ''),
    list.pricing, fields -> 'questions', list.photos, (fields ->> 'enabled')::boolean)
  on conflict (id) do update set category_id = excluded.category_id, name = excluded.name, synonyms = excluded.synonyms, tier = excluded.tier, trade = excluded.trade,
    gate = excluded.gate, pricing = excluded.pricing, questions = excluded.questions, photos = excluded.photos, enabled = excluded.enabled;
end $$;
create function public.save_category(category text, name text, place int, enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('trust');
  if category !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(trim(coalesce(name, ''))) < 3 then perform private.fail('bad_value'); end if;
  insert into public.categories as c (id, name, position, enabled) values (category, trim(save_category.name), place, save_category.enabled)
  on conflict (id) do update set name = excluded.name, position = excluded.position, enabled = excluded.enabled;
end $$;

create function public.staff_words() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('trust');
  return jsonb_build_object('jobs', (select coalesce(jsonb_agg(to_jsonb(r) order by r.tier desc, r.id), '[]') from private.word_rules r),
    'messages', (select coalesce(jsonb_agg(to_jsonb(r) order by r.kind, r.id), '[]') from private.message_rules r));
end $$;
-- says is a tier from 2 to 5 for jobs, or "payment" or "abuse" for messages. Null takes the pattern away.
create function public.save_words(for_jobs boolean, old_id bigint, pattern text, says text, about text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('trust');
  if says is not null then
    begin
      -- One that matches nothing in particular, or is not valid, would stop every post.
      if length(trim(coalesce(pattern, ''))) < 3 or '' ~* pattern or 'mow the lawn on tuesday' ~* ('\m' || pattern) then perform private.fail('bad_value'); end if;
    exception when invalid_regular_expression then
      perform private.fail('bad_value');
    end;
  end if;
  if for_jobs then
    delete from private.word_rules r where r.id = old_id;
    if says is not null then insert into private.word_rules (pattern, tier, about) values (trim(save_words.pattern), says::int, trim(save_words.about)); end if;
  else
    delete from private.message_rules r where r.id = old_id;
    if says is not null then insert into private.message_rules (pattern, kind, about) values (trim(save_words.pattern), says, trim(save_words.about)); end if;
  end if;
end $$;

-- The team and the log -----------------------------------------------------------------------------------

create function public.staff_team() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('owner');
  return (select coalesce(jsonb_agg(private.person(x.user_id) || jsonb_build_object('email', u.email, 'roles', x.roles,
      'second_factor', exists (select 1 from auth.mfa_factors f where f.user_id = x.user_id and f.status = 'verified')) order by u.email), '[]')
    from (select s.user_id, array_agg(s.role order by s.role) as roles from private.staff s group by 1) x join auth.users u on u.id = x.user_id);
end $$;
create function public.save_staff(member_email text, role text, on_team boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('owner');
  who uuid := (select u.id from auth.users u where lower(u.email) = lower(trim(member_email)) and u.email_confirmed_at is not null);
begin
  if who is null then perform private.fail('not_found'); end if;
  if on_team then
    insert into private.staff (user_id, role) values (who, save_staff.role) on conflict do nothing;
  else
    -- Two owners removing each other at once must not leave none.
    perform pg_advisory_xact_lock(hashtextextended('owners', 0));
    if save_staff.role = 'owner' and (select count(*) from private.staff s where s.role = 'owner') = 1 then perform private.fail('last_owner'); end if;
    delete from private.staff s where s.user_id = who and s.role = save_staff.role;
    if not exists (select 1 from private.staff s where s.user_id = who) then delete from auth.mfa_factors f where f.user_id = who; end if;
  end if;
end $$;

create function public.staff_audit(older_than bigint default null, about text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff('owner');
  return (select coalesce(jsonb_agg(x.r), '[]') from (select to_jsonb(l) - 'actor' || jsonb_build_object('actor', private.person(l.actor)) as r from private.audit_log l
    where (older_than is null or l.id < older_than) and (about is null or l.target ilike '%' || trim(about) || '%' or l.action = trim(about))
    order by l.id desc limit 100) x);
end $$;

grant execute on function public.my_staff_roles, public.staff_home, public.staff_concerns, public.close_concern, public.staff_find_members, public.staff_member,
  public.suspend_member, public.restore_member, public.staff_checks, public.decide_check, public.decide_review, public.take_down_job, public.take_down_words, public.staff_licenses, public.decide_license, public.staff_rules,
  public.save_rule, public.decide_rule, public.staff_jobs, public.staff_job, public.decide_photo, public.remove_review, public.staff_money, public.decide_approval,
  public.staff_settings, public.save_setting, public.save_flag, public.staff_catalog, public.save_service, public.save_category, public.staff_words, public.save_words,
  public.staff_team, public.save_staff, public.staff_audit to authenticated;
grant execute on function private.is_staff, private.second_factor, private.may_open_photo to authenticated;
