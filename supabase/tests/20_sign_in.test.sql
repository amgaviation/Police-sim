begin;
set local search_path = public, extensions;
select plan(27);

insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-4000-8000-0000000000aa', 'ana2@example.com', now());

create function pg_temp.text_to(number text) returns text language sql as $$
  select coalesce(private.send_code_by_text(jsonb_build_object(
    'user', jsonb_build_object('id', '00000000-0000-4000-8000-0000000000aa', 'new_phone', number),
    'sms', jsonb_build_object('otp', '123456', 'phone', number))) -> 'error' ->> 'http_code', 'sent') $$;

create function pg_temp.mail(kind text, extra jsonb default '{}') returns text language sql as $$
  select coalesce(private.send_email(jsonb_build_object(
    'user', jsonb_build_object('id', '00000000-0000-4000-8000-0000000000aa', 'email', 'ana2@example.com', 'new_email', 'new@example.com'),
    'email_data', jsonb_build_object('email_action_type', kind, 'token', '111111', 'token_new', '222222') || extra)) -> 'error' ->> 'message', 'sent') $$;

select is(pg_temp.text_to('13135550111'), '403', 'no text without a recent sign-in');
select is(pg_temp.mail('email_change'), 'sign_in_again', 'no email change without a recent sign-in');
insert into private.sensitive_grants values ('00000000-0000-4000-8000-0000000000aa', now() + interval '5 minutes');
select is(private.send_code_by_text('{"user":{"id":"00000000-0000-4000-8000-0000000000aa","phone":"13135550111"},"sms":{"otp":"1","phone":"13135550111"}}')
  -> 'error' ->> 'http_code', '422', 'a code to sign in with a phone number is refused');
select is(pg_temp.text_to('16005550111'), '422', 'a number that is not in a state is refused');

select is(pg_temp.mail('email_change'), 'sent', 'a member with a recent sign-in changes their email');
select ok((select body like '%111111%' from private.outbox where recipient = 'ana2@example.com'), 'the current address gets its code');
select ok((select body like '%222222%' from private.outbox where recipient = 'new@example.com'), 'the new address gets its own code');
select is(pg_temp.mail('recovery'), 'Sign in with Apple, Google, or your email.', 'there is no password to recover');
select is(pg_temp.mail('phone_changed_notification'), 'sent', 'a change is announced');
select pg_temp.mail('magiclink') from generate_series(1, 8);
select is(pg_temp.mail('magiclink'), 'Too many codes. Try again later.', 'one address gets a limited number of codes');

select throws_ok($$ update auth.users set encrypted_password = 'x' where id = '00000000-0000-4000-8000-0000000000aa' $$,
  '42501', 'passwords_are_off', 'a member cannot gain a password');
select throws_ok($$ insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), '00000000-0000-4000-8000-0000000000aa', 'totp', 'unverified', now(), now()) $$,
  '42501', 'sign_in_again', 'only staff add a second factor');

select is(pg_temp.text_to('13135550111'), 'sent', 'a US number gets its code');
select is(pg_temp.text_to('14165550111'), '422', 'a Canadian number is refused');
select is(pg_temp.text_to('18765550111'), '422', 'a Caribbean number is refused');
select is(pg_temp.text_to('447700900123'), '422', 'an overseas number is refused');
select is(pg_temp.text_to(null), '422', 'a missing number is refused');
select pg_temp.text_to('13135550111') from generate_series(1, 3);
select is(pg_temp.text_to('13135550111'), '429', 'the fifth text to one number in an hour is refused');
select is((select count(*)::int from private.outbox where recipient = '+13135550111'), 4, 'a refused text is not queued');
update settings set value = '0' where key = 'sms_total_day';
select is(pg_temp.text_to('13135550112'), '429', 'the daily total stops all texts');

select is(private.before_new_member('{"user":{"email":"","phone":"13135550111"}}') -> 'error' ->> 'http_code', '422',
  'a phone-only sign-up is refused');
select is(private.before_new_member('{"user":{"email":"ana@example.com"}}'), '{}', 'an email sign-up is allowed');

create function pg_temp.signed_in(minutes_ago int, how text default 'otp') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', '00000000-0000-4000-8000-0000000000aa',
    'amr', jsonb_build_array(jsonb_build_object('method', how,
      'timestamp', extract(epoch from now())::bigint - minutes_ago * 60)))::text, true) $$;
select pg_temp.signed_in(11);
select throws_ok($$ select allow_contact_change() $$, '42501', 'sign_in_again', 'an 11-minute-old sign-in is too old');
select pg_temp.signed_in(1, 'password');
select throws_ok($$ select allow_contact_change() $$, '42501', 'sign_in_again', 'a password does not count as a recent sign-in');
select pg_temp.signed_in(9);
select lives_ok($$ select allow_contact_change() $$, 'a 9-minute-old sign-in is enough');
select set_config('role', 'anon', true);
select throws_ok($$ select allow_contact_change() $$, '42501', null, 'a guest cannot call it');
select set_config('role', 'authenticated', true);
select throws_ok($$ select shown from settings where key = 'sms_total_day' and 1 / (select count(*) from settings where not shown) > 0 $$,
  '22012', null, 'members cannot see the hidden limits');
select * from finish();
rollback;
