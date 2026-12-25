begin;
set local search_path = public, extensions;
select plan(14);

create function pg_temp.text_to(number text) returns text language sql as $$
  select coalesce(private.send_code_by_text(jsonb_build_object(
    'user', jsonb_build_object('id', '00000000-0000-4000-8000-0000000000aa'),
    'sms', jsonb_build_object('otp', '123456', 'phone', number))) -> 'error' ->> 'http_code', 'sent') $$;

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

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000aa', 'ana2@example.com');
create function pg_temp.signed_in(minutes_ago int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', '00000000-0000-4000-8000-0000000000aa',
    'amr', jsonb_build_array(jsonb_build_object('method', 'otp',
      'timestamp', extract(epoch from now())::bigint - minutes_ago * 60)))::text, true) $$;
select pg_temp.signed_in(11);
select throws_ok($$ select allow_contact_change() $$, '42501', 'sign_in_again', 'an 11-minute-old sign-in is too old');
select pg_temp.signed_in(9);
select lives_ok($$ select allow_contact_change() $$, 'a 9-minute-old sign-in is enough');
select set_config('role', 'anon', true);
select throws_ok($$ select allow_contact_change() $$, '42501', null, 'a guest cannot call it');
select set_config('role', 'authenticated', true);
select throws_ok($$ select shown from settings where key = 'sms_total_day' and 1 / (select count(*) from settings where not shown) > 0 $$,
  '22012', null, 'members cannot see the hidden limits');
select * from finish();
rollback;
