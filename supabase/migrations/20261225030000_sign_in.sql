-- Sign-in rules, code limits, and proof of a recent sign-in.

-- Counts attempts in a window. Returns false once the limit is reached.
create table private.rate_counts (
  bucket text not null,
  window_start timestamptz not null,
  used int not null default 1,
  primary key (bucket, window_start)
);
alter table private.rate_counts enable row level security;
create index on private.rate_counts (window_start);

create function private.within_limit(bucket text, allowed int, per interval) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  start timestamptz := date_bin(per, now(), timestamptz '2020-01-01');
  total int;
begin
  insert into private.rate_counts as c (bucket, window_start) values (within_limit.bucket, start)
  on conflict on constraint rate_counts_pkey do update set used = c.used + 1
  returning c.used into total;
  return total <= allowed;
end $$;

-- Messages waiting for the sender. The fake provider keeps their text, which is where a developer reads codes.
create table private.outbox (
  id bigint generated always as identity primary key,
  channel text not null check (channel in ('sms', 'push', 'email')),
  recipient text not null,
  subject text,
  body text not null,
  created_at timestamptz not null default now(),
  -- A code is useless once it expires, so it is not sent late.
  expires_at timestamptz not null default now() + interval '1 day',
  attempts int not null default 0,
  next_try_at timestamptz not null default now(),
  sent_at timestamptz,
  problem text
);
create index on private.outbox (next_try_at) where sent_at is null;
alter table private.outbox enable row level security;

insert into public.settings (key, value, about, shown) values
  ('sms_per_number_hour', '4', 'Texts one phone number can receive in an hour.', false),
  ('sms_per_network_hour', '20', 'Texts one internet address can request in an hour.', false),
  ('sms_per_member_day', '8', 'Texts one member can request in a day.', false),
  ('sms_total_day', '2000', 'Texts the whole service can send in a day. Protects against paid-text fraud.', false);

create function private.setting_int(name text) returns int
language sql stable set search_path = '' as $$
  select (value #>> '{}')::int from public.settings where key = name
$$;

create function private.auth_error(code int, message text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('error', jsonb_build_object('http_code', code, 'message', message))
$$;

-- Called by Auth instead of its own text sender, inside its transaction: if Auth then refuses the change, nothing is sent.
create function private.send_code_by_text(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member text := event -> 'user' ->> 'id';
  phone text := ltrim(event -> 'sms' ->> 'phone', '+');
begin
  -- US only. +1 also covers Canada and the Caribbean, so those area codes are named and refused.
  if phone is null or phone !~ '^1[2-9][0-9]{2}[2-9][0-9]{6}$' or substr(phone, 2, 3) in (
    '204','226','236','249','250','257','263','289','306','343','354','365','367','368','382','403','416','418','428',
    '431','437','438','450','460','468','474','506','514','519','548','579','581','584','587','604','613','639','647',
    '672','683','705','709','742','753','778','780','782','807','819','825','867','873','879','902','905','942',
    '242','246','264','268','284','345','441','473','649','658','664','721','758','767','784','809','829','849',
    '868','869','876','900') then
    return private.auth_error(422, 'Use a US mobile number.');
  end if;
  if not private.within_limit('sms:number:' || phone, private.setting_int('sms_per_number_hour'), '1 hour')
    or not private.within_limit('sms:network:' || coalesce(event -> 'metadata' ->> 'ip_address', 'none'),
      private.setting_int('sms_per_network_hour'), '1 hour')
    or not private.within_limit('sms:member:' || member, private.setting_int('sms_per_member_day'), '1 day')
    or not private.within_limit('sms:all', private.setting_int('sms_total_day'), '1 day') then
    return private.auth_error(429, 'Too many codes. Try again later.');
  end if;
  insert into private.outbox (channel, recipient, body, expires_at)
  values ('sms', '+' || phone, 'Your I''ll Do It code is ' || (event -> 'sms' ->> 'otp') || '. We never ask you for it.',
    now() + interval '10 minutes');
  return '{}';
end $$;

-- Accounts start with Apple, Google, or an email code. A phone number is added afterwards.
create function private.before_new_member(event jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if coalesce(event -> 'user' ->> 'email', '') = '' then
    return private.auth_error(422, 'Sign up with Apple, Google, or your email.');
  end if;
  return '{}';
end $$;

grant usage on schema private to supabase_auth_admin;
grant execute on function private.send_code_by_text, private.before_new_member to supabase_auth_admin;

-- Payout, email, and phone changes need a sign-in within the last ten minutes.
create function private.signed_in_recently() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((
    select max((m ->> 'timestamp')::bigint) from jsonb_array_elements(auth.jwt() -> 'amr') m
  ) > extract(epoch from now() - interval '10 minutes'), false)
$$;

create table private.sensitive_grants (
  user_id uuid primary key references auth.users on delete cascade,
  expires_at timestamptz not null
);
alter table private.sensitive_grants enable row level security;

-- The app calls this just before it asks Auth to change an email or phone number.
create function public.allow_contact_change() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.signed_in_recently() then
    raise exception 'sign_in_again' using errcode = '42501';
  end if;
  insert into private.sensitive_grants values (auth.uid(), now() + interval '5 minutes')
  on conflict (user_id) do update set expires_at = excluded.expires_at;
end $$;
grant execute on function public.allow_contact_change to authenticated;

create function private.guard_contact_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.sensitive_grants g where g.user_id = new.id and g.expires_at > now()) then
    raise exception 'sign_in_again' using errcode = '42501';
  end if;
  return new;
end $$;
-- Fires when a change is requested, not when its code is confirmed, and not on sign-in.
create trigger guard_contact_change before update of email_change, phone_change on auth.users
  for each row when (
    (new.email_change is distinct from old.email_change and coalesce(new.email_change, '') <> '')
    or (new.phone_change is distinct from old.phone_change and coalesce(new.phone_change, '') <> ''))
  execute function private.guard_contact_change();
