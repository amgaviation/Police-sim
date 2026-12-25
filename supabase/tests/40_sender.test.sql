begin;
set local search_path = public, extensions;
select plan(14);

delete from private.outbox;
insert into private.outbox (channel, recipient, body) values ('sms', '+13135550101', 'one'), ('push', 'device', 'later');
insert into private.outbox (channel, recipient, body, expires_at) values ('sms', '+13135550102', 'stale code', now() - interval '1 second');
create temp table held as select decrypted_secret as key from vault.decrypted_secrets where name = 'sender_key';
grant select on held to anon, authenticated, service_role;

select ok(length((select key from held)) = 64, 'the database made its own sender key');
select set_config('role', 'authenticated', true);
select throws_ok($$ select * from claim_messages((select key from held)) $$, '42501', null, 'a member cannot read waiting messages');
select throws_ok($$ select finish_message(1) $$, '42501', null, 'a member cannot mark a message sent');
select throws_ok($$ select private.wake('send') $$, '42501', null, 'a member cannot wake the sender');
select set_config('role', 'anon', true);
select throws_ok($$ select * from claim_messages((select key from held)) $$, '42501', null, 'a guest cannot either');

select set_config('role', 'service_role', true);
select throws_ok($$ select * from claim_messages('nope') $$, '42501', 'wrong_sender_key', 'the key is checked');
select results_eq($$ select body from claim_messages((select key from held)) order by body desc $$, $$ values ('one'), ('later') $$, 'only what is still live is claimed');
select is_empty($$ select * from claim_messages((select key from held)) $$, 'a claimed message is not claimed twice');

select set_config('role', 'postgres', true);
select lives_ok($$ select finish_message(id, 'Twilio answered 500') from private.outbox where body = 'one' $$, 'a failure is recorded');
select ok((select sent_at is null and next_try_at > now() and problem = 'Twilio answered 500' from private.outbox where body = 'one'), 'a failed message waits to be tried again');
select lives_ok($$ select finish_message(id) from private.outbox where body = 'one' $$, 'a success is recorded');
select ok((select sent_at is not null and body = '' and problem is null from private.outbox where recipient = '+13135550101'), 'a sent text is erased');

update private.outbox set created_at = now() - interval '2 days', expires_at = now() - interval '1 minute';
select private.sweep();
select is_empty($$ select 1 from private.outbox $$, 'old messages are deleted');
select is((select count(*)::int from cron.job where jobname in ('retry-messages', 'sweep')), 2, 'both timers are set');
select * from finish();
rollback;
