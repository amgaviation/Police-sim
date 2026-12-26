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
  -- A code is useless once it expires, so it is not sent late. A receipt still matters after a day without the provider.
  expires_at timestamptz not null default now() + interval '2 days',
  attempts int not null default 0,
  next_try_at timestamptz not null default now(),
  sent_at timestamptz,
  problem text,
  -- For a notification: where a tap goes, and which earlier one it replaces.
  link text,
  replaces text,
  -- Worth an email if the phone turns out to be gone.
  matters boolean not null default false
);
create index on private.outbox (next_try_at) where sent_at is null;
alter table private.outbox enable row level security;

insert into public.settings (key, value, about, shown) values
  ('sms_per_number_hour', '4', 'Texts one phone number can receive in an hour.', false),
  ('sms_per_network_hour', '20', 'Texts one internet address can request in an hour.', false),
  ('sms_per_member_day', '8', 'Texts one member can request in a day.', false),
  ('sms_total_day', '2000', 'Texts the whole service can send in a day. Protects against paid-text fraud.', false),
  ('email_per_address_hour', '8', 'Code emails one address can receive in an hour.', false),
  ('email_per_network_hour', '60', 'Code emails one internet address can request in an hour.', false),
  ('email_total_day', '10000', 'Code emails the whole service can send in a day.', false);

create function private.setting_int(name text) returns int
language plpgsql stable set search_path = '' as $$
begin
  return (
  select (value #>> '{}')::int from public.settings where key = name);
end $$;

create function private.auth_error(code int, message text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('error', jsonb_build_object('http_code', code, 'message', message))
$$;

create table private.sensitive_grants (
  user_id uuid primary key references auth.users on delete cascade,
  expires_at timestamptz not null
);
alter table private.sensitive_grants enable row level security;

-- True for a few minutes after a member proves a recent sign-in with allow_contact_change.
create function private.may_change_contact(member uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.sensitive_grants g where g.user_id = member and g.expires_at > now())
$$;

-- Area codes in the 50 states and DC, from https://reports.nanpa.com/public/npa_report.csv on 2026-12-25.
-- +1 also covers Canada, the Caribbean, and paid numbers, so anything not listed gets no text.
create table private.us_area_codes (code text primary key check (code ~ '^[2-9][0-9]{2}$'));
alter table private.us_area_codes enable row level security;
insert into private.us_area_codes select unnest(array[
  '201', '202', '203', '205', '206', '207', '208', '209', '210', '212', '213', '214', '215', '216', '217', '218', '219', '220', '223', '224',
  '225', '227', '228', '229', '231', '234', '235', '239', '240', '248', '251', '252', '253', '254', '256', '260', '262', '267', '269', '270',
  '272', '274', '276', '279', '281', '283', '301', '302', '303', '304', '305', '307', '308', '309', '310', '312', '313', '314', '315', '316',
  '317', '318', '319', '320', '321', '323', '324', '325', '326', '327', '329', '330', '331', '332', '334', '336', '337', '339', '341', '346',
  '347', '350', '351', '352', '353', '357', '360', '361', '363', '364', '369', '380', '385', '386', '401', '402', '404', '405', '406', '407',
  '408', '409', '410', '412', '413', '414', '415', '417', '419', '423', '424', '425', '430', '432', '434', '435', '436', '440', '442', '443',
  '445', '447', '448', '457', '458', '463', '464', '465', '469', '470', '471', '472', '475', '478', '479', '480', '483', '484', '501', '502',
  '503', '504', '505', '507', '508', '509', '510', '512', '513', '515', '516', '517', '518', '520', '530', '531', '534', '539', '540', '541',
  '551', '557', '559', '561', '562', '563', '564', '567', '570', '571', '572', '573', '574', '575', '580', '582', '585', '586', '601', '602',
  '603', '605', '606', '607', '608', '609', '610', '612', '614', '615', '616', '617', '618', '619', '620', '621', '623', '624', '626', '628',
  '629', '630', '631', '636', '640', '641', '645', '646', '650', '651', '656', '657', '659', '660', '661', '662', '667', '669', '678', '679',
  '680', '681', '682', '686', '689', '701', '702', '703', '704', '706', '707', '708', '712', '713', '714', '715', '716', '717', '718', '719',
  '720', '724', '725', '726', '727', '728', '729', '730', '731', '732', '734', '737', '738', '740', '743', '747', '748', '754', '757', '760',
  '762', '763', '765', '769', '770', '771', '772', '773', '774', '775', '779', '781', '785', '786', '801', '802', '803', '804', '805', '806',
  '808', '810', '812', '813', '814', '815', '816', '817', '818', '820', '821', '826', '828', '830', '831', '832', '835', '837', '838', '839',
  '840', '843', '845', '847', '848', '850', '854', '856', '857', '858', '859', '860', '861', '862', '863', '864', '865', '870', '872', '878',
  '901', '903', '904', '906', '907', '908', '909', '910', '912', '913', '914', '915', '916', '917', '918', '919', '920', '924', '925', '928',
  '929', '930', '931', '934', '936', '937', '938', '940', '941', '943', '945', '947', '948', '949', '951', '952', '954', '956', '959', '970',
  '971', '972', '973', '975', '978', '979', '980', '983', '984', '985', '986', '989']);

-- Called by Auth instead of its own text sender, inside its transaction: if Auth then refuses the change, nothing is sent.
create function private.send_code_by_text(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member text := event -> 'user' ->> 'id';
  phone text := ltrim(event -> 'sms' ->> 'phone', '+');
begin
  -- Texts only confirm a number being added. A phone number never signs anyone in, because numbers get reassigned.
  if ltrim(event -> 'user' ->> 'new_phone', '+') is distinct from phone then
    return private.auth_error(422, 'Sign in with Apple, Google, or your email.');
  end if;
  if not private.may_change_contact(member::uuid) then return private.auth_error(403, 'sign_in_again'); end if;
  if phone is null or phone !~ '^1[2-9][0-9]{2}[2-9][0-9]{6}$'
    or not exists (select 1 from private.us_area_codes where code = substr(phone, 2, 3)) then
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

create function private.queue_code_email(address text, subject text, intro text, code text) returns void
language sql security definer set search_path = '' as $$
  insert into private.outbox (channel, recipient, subject, body, expires_at)
  values ('email', address, subject, intro || E'\n\n' || code || E'\n\n'
    || 'It works once and lasts 10 minutes. We never ask you for it. If you did not ask for this, ignore this email.',
    now() + interval '10 minutes')
$$;

-- Called by Auth instead of its own mail, before it saves anything, so a refused change emails nobody.
create function private.send_email(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  person jsonb := event -> 'user';
  mail jsonb := event -> 'email_data';
  kind text := mail ->> 'email_action_type';
  address text := person ->> 'email';
  target text := lower(coalesce(case when kind = 'email_change' then nullif(person ->> 'new_email', '') end, address));
begin
  if kind like '%\_notification' then
    insert into private.outbox (channel, recipient, subject, body)
    values ('email', coalesce(nullif(mail ->> 'old_email', ''), address), 'Your sign-in details changed',
      'The email, phone number, or sign-in method on your I''ll Do It account was just changed.' || E'\n\n'
      || 'If this was you, there is nothing to do. If it was not, open the app, go to You, and choose "Sign out everywhere". Then contact support.');
    return '{}';
  end if;
  -- There are no passwords here, so there is nothing to recover.
  if kind not in ('signup', 'magiclink', 'email', 'email_change') then
    return private.auth_error(422, 'Sign in with Apple, Google, or your email.');
  end if;
  if kind = 'email_change' and not private.may_change_contact((person ->> 'id')::uuid) then
    return private.auth_error(403, 'sign_in_again');
  end if;
  if not private.within_limit('email:address:' || target, private.setting_int('email_per_address_hour'), '1 hour')
    or not private.within_limit('email:network:' || coalesce(event -> 'metadata' ->> 'ip_address', 'none'),
      private.setting_int('email_per_network_hour'), '1 hour')
    or not private.within_limit('email:all', private.setting_int('email_total_day'), '1 day') then
    return private.auth_error(429, 'Too many codes. Try again later.');
  end if;
  if kind = 'email_change' then
    -- With two addresses to confirm, "token" belongs to the current one and "token_new" to the new one.
    if coalesce(mail ->> 'token_new', '') <> '' then
      perform private.queue_code_email(address, 'Confirm your email change',
        'Someone asked to change the email on your I''ll Do It account. If it was you, enter this code:', mail ->> 'token');
    end if;
    perform private.queue_code_email(target, 'Confirm your new email',
      'Enter this code to use this email with I''ll Do It:', coalesce(nullif(mail ->> 'token_new', ''), mail ->> 'token'));
  else
    perform private.queue_code_email(target, 'Your I''ll Do It code', 'Enter this code to sign in to I''ll Do It:', mail ->> 'token');
  end if;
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
grant execute on function private.send_code_by_text, private.send_email, private.before_new_member, private.auth_error
  to supabase_auth_admin;

-- Payout, email, and phone changes need a sign-in within the last ten minutes.
-- Only a code or an outside account counts. A password or an authenticator could have been added by whoever holds a stolen phone.
create function private.signed_in_recently() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((
    select max((m ->> 'timestamp')::bigint) from jsonb_array_elements(auth.jwt() -> 'amr') m
    where m ->> 'method' in ('otp', 'oauth')
  ) > extract(epoch from now() - interval '10 minutes'), false)
$$;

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
  if not private.may_change_contact(new.id) then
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

-- Nobody has a password here. One set from a stolen session would outlive signing out everywhere, and one set while
-- signing up with somebody else's address would still work after that person had confirmed it.
create function private.refuse_password() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null and new.encrypted_password is distinct from old.encrypted_password then
    raise exception 'passwords_are_off' using errcode = '42501';
  end if;
  new.encrypted_password := '';
  return new;
end $$;
create trigger refuse_password before insert or update of encrypted_password, email_confirmed_at on auth.users
  for each row when (coalesce(new.encrypted_password, '') <> '') execute function private.refuse_password();

-- Only staff use a second factor, and adding one needs a recent sign-in like any other sensitive change.
create function private.guard_second_factor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.staff s where s.user_id = new.user_id)
    or not private.may_change_contact(new.user_id) then
    raise exception 'sign_in_again' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_second_factor before insert on auth.mfa_factors
  for each row execute function private.guard_second_factor();

-- Auth's own lifetime for texted codes differs between hosted and local, so the ten minutes are enforced here.
create function private.refuse_old_text_code() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'code_expired' using errcode = '42501';
end $$;
create trigger refuse_old_text_code before update of phone on auth.users
  for each row when (new.phone is distinct from old.phone and new.phone = old.phone_change
    and old.phone_change_sent_at < now() - interval '10 minutes')
  execute function private.refuse_old_text_code();

-- Guesses at a store reviewer's fixed code, for all of them together. The code only works while the owner has it switched on.
create function public.review_try() returns boolean
language sql security definer set search_path = '' as $$ select private.within_limit('review', 20, '1 hour') $$;
grant execute on function public.review_try to service_role;
