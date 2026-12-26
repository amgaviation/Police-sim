begin;
set local search_path = public, extensions;
select plan(206);
update settings set value = '1000000' where key = 'second_approver_cents';

-- Starts from empty books, whatever this database was used for before. All of it comes back at the end.
set local session_replication_role = replica;
delete from private.ledger_entries; delete from private.ledger_txns; delete from private.money_ops; delete from private.bank_disputes;
delete from refunds; delete from earnings; delete from change_orders; delete from payments; delete from job_parts;
delete from worker_services;
set local session_replication_role = origin;

-- Ana and Dee hire. Ben works. Eve works and is Pro. Sam is staff.
create function pg_temp.id(who text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-00000000000' || who)::uuid $$;
create function pg_temp.job(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.as_user(who text, level text default 'aal1', fresh boolean default false) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id(who), 'role', 'authenticated', 'aal', level, 'amr',
    jsonb_build_array(jsonb_build_object('method', 'otp', 'timestamp', extract(epoch from now())::bigint - case when fresh then 5 else 9999 end))
    || case level when 'aal2' then jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint - 9999)) else '[]' end)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_server() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end $$;

insert into auth.users (id, email, phone, phone_confirmed_at)
select pg_temp.id(who), who || '-pay@example.com', '1555555020' || n, now() from unnest(array['a', 'b', 'd', 'e', 'f']) with ordinality t(who, n);
update accounts set adult_attested_at = now(), terms_version = private.setting_text('terms_version'), work_terms_version = private.setting_text('work_terms_version') where user_id in (select pg_temp.id(w) from unnest(array['a', 'b', 'd', 'e', 'f']) w);
update profiles set display_name = 'Test ' || right(user_id::text, 1) where user_id in (select pg_temp.id(w) from unnest(array['a', 'b', 'd', 'e', 'f']) w);
insert into private.staff (user_id, role) values (pg_temp.id('f'), 'owner');
insert into services (id, category_id, name, tier, pricing, questions) values ('t-pay', 'lawn-garden', 'Test paid work', 1, '{fixed,hourly,offers}', '[]');
insert into verifications (user_id, kind, status) values (pg_temp.id('b'), 'identity', 'passed'), (pg_temp.id('e'), 'identity', 'passed');
insert into worker_profiles (user_id, state, zip, radius_miles, status) values (pg_temp.id('b'), 'MI', '48220', 15, 'active'), (pg_temp.id('e'), 'MI', '48220', 15, 'active');
insert into worker_services (worker_id, service_id, pricing, rate_cents, instant_book) values
  (pg_temp.id('b'), 't-pay', 'fixed', 4000, true), (pg_temp.id('e'), 't-pay', 'fixed', 4000, true);

-- Plays the payment provider. `answers` replaces its answer for a kind of request.
create function pg_temp.settle(answers jsonb default '{}') returns int language plpgsql security definer as $$
declare
  o jsonb;
  n int := 0;
begin
  for i in 1..6 loop
    for o in select claim_money((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key')) loop
      n := n + 1;
      perform finish_money((o ->> 'id')::uuid, coalesce(answers -> (o ->> 'kind'), jsonb_build_object('done', jsonb_build_object(
        'intent', 'pi_' || (o ->> 'id'), 'charge', 'ch_' || (o ->> 'id'), 'transfer', 'tr_' || (o ->> 'id'), 'reversal', 'trr_' || (o ->> 'id'),
        'refund', 're_' || (o ->> 'id'), 'entry', 'txn_' || (o ->> 'id'), 'cost', 100, 'capture_before', now() + interval '6 days'))));
    end loop;
  end loop;
  -- After everything the provider does, the books balance.
  if (select sum(cents) from private.ledger_entries) <> 0 then raise exception 'the ledger does not balance'; end if;
  return n;
end $$;

-- A booked job, starting `ahead` from now.
create function pg_temp.booked(n int, worker text default 'b', price int default 4000, ahead interval default '1 hour', customer text default 'a',
  hours numeric default null, minutes int default 60, stages jsonb default null) returns void language plpgsql security definer as $$
begin
  insert into public.jobs (id, customer_id, service_id, title, state, tier, pricing, price_cents, hours, asked_cents, asked_hours, earliest, latest, city, in_state, zip, point, time_zone, sent_hash)
  select pg_temp.job(n), pg_temp.id(customer), 't-pay', 'Job number ' || n, 'open', 1, case when hours is null then 'fixed' else 'hourly' end, price, hours, price, hours,
    now() - interval '1 hour', now() + ahead + interval '1 day', 'Ferndale', 'MI', '48220', z.point, 'America/New_York', 'x' from private.zips z where z.zip = '48220';
  perform private.book(pg_temp.job(n), 'accept_offer', 'customer', pg_temp.id(worker), price, hours, now() + ahead, minutes, stages);
end $$;
-- Works a booked job up to handing it in.
create function pg_temp.worked(n int, worker text default 'b') returns void language plpgsql as $$
begin
  perform pg_temp.settle();
  perform pg_temp.as_user(worker);
  perform public.start_job(pg_temp.job(n));
  perform public.submit_job(pg_temp.job(n));
  perform pg_temp.settle();
end $$;
create function pg_temp.approved(n int, customer text default 'a') returns void language plpgsql as $$
begin
  perform pg_temp.as_user(customer);
  perform public.approve_job(pg_temp.job(n));
  perform pg_temp.settle();
  perform pg_temp.as_server();
end $$;
create function pg_temp.card(who text, ref text) returns uuid language sql security definer as $$
  select public.save_card(pg_temp.id(who), jsonb_build_object('method', ref, 'fingerprint', 'print_' || ref, 'brand', 'visa', 'last4', '4242', 'exp_month', 12, 'exp_year', 2030)) $$;
create function pg_temp.pay(n int, of_kind text default 'work') returns public.payments language sql security definer as $$
  select p from public.payments p where p.job_id = pg_temp.job(n) and p.kind = of_kind order by p.created_at desc, p.authorize_at desc limit 1 $$;
create function pg_temp.earned(n int, of_kind text default 'work') returns public.earnings language sql security definer as $$
  select e from public.earnings e where e.job_id = pg_temp.job(n) and e.kind = of_kind limit 1 $$;
create function pg_temp.bal(account text, who text default null) returns bigint language sql security definer as $$
  select private.balance(account, case when who is not null then pg_temp.id(who) end) $$;
create function pg_temp.ops(n int, of_kind text) returns int language sql security definer as $$
  select count(*)::int from private.money_ops o left join public.earnings e on e.id = o.earning_id left join public.refunds r on r.id = o.refund_id
    join public.payments p on p.id = coalesce(o.payment_id, e.payment_id, r.payment_id) where p.job_id = pg_temp.job(n) and o.kind = of_kind $$;
create function pg_temp.part(title text) returns uuid language sql security definer as $$ select id from public.job_parts p where p.job_id = pg_temp.job(12) and p.title = part.title $$;
create function pg_temp.stuck() returns uuid language sql security definer as $$ select id from private.money_ops where state = 'stuck' $$;
create function pg_temp.chosen(who text) returns uuid language sql security definer as $$ select id from public.cards where user_id = pg_temp.id(who) and chosen $$;
do $$ declare f record; begin
  for f in select oid::regprocedure as sig from pg_proc where pronamespace = pg_my_temp_schema() loop execute 'grant execute on function ' || f.sig || ' to public'; end loop;
end $$;

-- Cards
select throws_ok($$ select pg_temp.booked(1) $$, 'P0001', 'card_required', 'nobody is booked without a card on file');
select pg_temp.card('a', 'one');
select pg_temp.card('d', 'dee');
select pg_temp.as_user('a');
select is((select count(*)::int from cards), 1, 'a member sees their own card only');
select throws_ok($$ select method_ref from cards $$, '42501', null, 'and never the provider''s reference');
select throws_ok($$ select fingerprint from cards $$, '42501', null, 'or the fingerprint');
select throws_ok($$ insert into cards (user_id) values (auth.uid()) $$, '42501', null, 'nobody writes a card directly');
select throws_ok($$ select save_card(auth.uid(), '{}') $$, '42501', null, 'only the server saves a card');
select throws_ok($$ select claim_money('x') $$, '42501', null, 'only the server does what the money list says');
select throws_ok($$ select finish_money(gen_random_uuid(), '{}') $$, '42501', null, 'or records that it was done');
select pg_temp.as_server();
select throws_ok($$ select claim_money('wrong') $$, '42501', 'wrong_sender_key', 'and only with the key');

-- Holding and paying
select pg_temp.booked(1, ahead => '5 days');
select is((pg_temp.pay(1)).state, 'planned', 'a card is not held five days ahead');
select is((pg_temp.pay(1)).authorize_at, now() + interval '3 days', 'it is held 48 hours before the start');
select is(pg_temp.settle(), 0, 'so nothing is asked of the provider yet');
update payments set authorize_at = now() where job_id = pg_temp.job(1);
update jobs set starts_at = now() + interval '1 hour', ends_at = now() + interval '2 hours' where id = pg_temp.job(1);
select private.advance_money();
select pg_temp.as_user('b');
select throws_ok($$ select head_out(pg_temp.job(1)) $$, 'P0001', 'payment_not_ready', 'a worker does not set out before the card is held');
select is((select pays from job_money(pg_temp.job(1))), 'checking', 'and can see why');
select is((select count(*)::int from payments), 0, 'a worker cannot read the payment itself');
select is(pg_temp.settle(), 1, 'the hold is placed');
select is((pg_temp.pay(1)).state, 'authorized', 'and recorded');
select is((select worker_cents from job_money(pg_temp.job(1))), 3400, 'the worker sees what they will get');
select is((select commission_bps from job_money(pg_temp.job(1))), 1500, 'and the share we take');
select pg_temp.as_user('d');
select is((select count(*)::int from job_money(pg_temp.job(1))), 0, 'someone else sees nothing');
select is((select count(*)::int from job_parts), 0, 'not even the parts of the job');
select pg_temp.as_user('a');
select is((select count(*)::int from payments), 1, 'the customer reads their payment');
select throws_ok($$ select intent_ref from payments $$, '42501', null, 'without the provider''s reference');
select is((select worker_cents from job_money(pg_temp.job(1))), null, 'the customer is not shown the worker''s share');
select is((select commission_bps from job_money(pg_temp.job(1))), null, 'or ours');
select throws_ok($$ update payments set state = 'captured' $$, '42501', null, 'nobody changes a payment directly');
select pg_temp.as_server();
select is(pg_temp.bal('processor'), 0::bigint, 'a hold moves no money');
select pg_temp.worked(1);
select pg_temp.as_server();
select is((pg_temp.pay(1)).state, 'captured', 'handing the work in takes the payment');
select is(pg_temp.bal('processor'), 3900::bigint, 'our balance grows by the price less the card cost');
select is(pg_temp.bal('held'), -4000::bigint, 'and the money is held for the job');
select is((pg_temp.earned(1)).id, null, 'the worker has not earned it before it is approved');
select pg_temp.approved(1);
select results_eq($$ select gross_cents, commission_cents, net_cents, state from earnings where job_id = pg_temp.job(1) $$,
  $$ values (4000, 600, 3400, 'waiting') $$, 'approval splits it 15 to 85');
select is((pg_temp.earned(1)).available_at, now() + interval '72 hours', 'a new worker''s money waits three days');
select is(array[pg_temp.bal('held'), pg_temp.bal('commission'), pg_temp.bal('worker_payable', 'b')], array[0, -600, -3400]::bigint[], 'the ledger agrees');
select finish_money(id, '{"done": {"charge": "again", "entry": "again", "cost": 5}}') from private.money_ops where kind = 'capture';
select is(pg_temp.bal('processor'), 3900::bigint, 'hearing about it twice changes nothing');

-- Sending it to the worker
select pg_temp.as_user('b');
select throws_ok($$ select may_set_up_payouts() $$, '42501', 'sign_in_again', 'payout setup needs a recent sign-in');
select pg_temp.as_user('b', fresh => true);
select lives_ok($$ select may_set_up_payouts() $$, 'and works after one');
select is((select started from payout_status()), false, 'there is no payout account yet');
select pg_temp.as_server();
update earnings set available_at = now() where job_id = pg_temp.job(1);
select private.advance_money();
select is(pg_temp.settle(), 0, 'nothing is sent without a payout account');
select save_payout_account(pg_temp.id('b'), '{"ref": "acct_b", "ready": true, "needs_more": false, "bank_last4": "6789", "bank_key": "k1"}');
select is(pg_temp.settle(), 1, 'finishing the account sends what was waiting');
select results_eq($$ select state, sent_cents from earnings where job_id = pg_temp.job(1) $$, $$ values ('sent', 3400) $$, 'all of it');
select is(array[pg_temp.bal('worker_payable', 'b'), pg_temp.bal('processor')], array[0, 500]::bigint[], 'and what is left is ours');
select private.advance_money();
select is(pg_temp.settle(), 0, 'it is sent once');
select pg_temp.as_user('b');
select is((select net_cents from earnings), 3400, 'the worker reads their earnings');
select throws_ok($$ select transfer_ref from earnings $$, '42501', null, 'without the provider''s reference');
select pg_temp.as_user('a');
select is((select count(*)::int from earnings), 0, 'the customer cannot');
select pg_temp.as_server();
select note_phone(pg_temp.job(700), pg_temp.id('b'), 'ios', true);
select save_payout_account(pg_temp.id('b'), '{"ref": "acct_b", "ready": true, "needs_more": false, "bank_last4": "1111", "bank_key": "k2"}');
select is((select hold_until from private.payout_accounts where user_id = pg_temp.id('b')), now() + interval '72 hours', 'a new bank account pauses payouts');
select isnt_empty($$ select 1 from private.outbox where recipient = 'b-pay@example.com' and subject = 'Your payout account changed' $$, 'and the worker is told by email');
select throws_ok($$ select save_payout_account(pg_temp.id('e'), '{"ref": "acct_b", "ready": true, "needs_more": false}') $$, '23505', null,
  'one payout account belongs to one worker');
update private.payout_accounts set hold_until = null;
update settings set value = '0' where key = 'new_worker_jobs';
select note_payout('acct_b', 'po_1', 3400, 'paid', current_date);
select note_payout('acct_b', 'po_1', 3400, 'paid', current_date);
select pg_temp.as_user('b');
select is((select count(*)::int from payouts), 1, 'a bank payout shows once');
select pg_temp.as_user('a');
select is((select count(*)::int from payouts), 0, 'to that worker only');
select pg_temp.as_server();

-- A card that does not work
select pg_temp.booked(2);
select pg_temp.settle('{"authorize": {"refused": "funds", "intent": "pi_bad"}}');
select results_eq($$ select state, problem from payments where job_id = pg_temp.job(2) $$, $$ values ('failed', 'funds') $$, 'a refused hold is recorded');
select isnt_empty($$ select 1 from private.outbox where recipient = 'a-pay@example.com' and subject = 'Your payment needs attention' $$, 'the customer is emailed');
select pg_temp.as_user('b');
select throws_ok($$ select start_job(pg_temp.job(2)) $$, 'P0001', 'payment_not_ready', 'work cannot start');
select is((select problem from job_money(pg_temp.job(2))), null, 'the worker is not told why');
select throws_ok($$ select retry_payment((pg_temp.pay(2)).id) $$, '42501', 'not_your_job', 'and cannot retry it');
select pg_temp.as_user('a');
select is((select problem from job_money(pg_temp.job(2))), 'funds', 'the customer is');
select retry_payment((pg_temp.pay(2)).id);
select is(pg_temp.settle(), 2, 'a retry lets the old request go and makes a new one');
select is((pg_temp.pay(2)).state, 'authorized', 'which works');
select pg_temp.as_server();

-- The bank wants the customer to confirm
select pg_temp.booked(3, ahead => '3 hours');
select pg_temp.settle('{"authorize": {"refused": "authenticate", "intent": "pi_auth"}}');
select is(find_intent(pg_temp.id('a'), (pg_temp.pay(3)).id), 'pi_auth', 'the customer can confirm it');
select is(find_intent(pg_temp.id('d'), (pg_temp.pay(3)).id), null, 'nobody else can');
select note_intent('pi_auth', jsonb_build_object('state', 'authorized', 'cents', 4000, 'capture_before', now() + interval '5 days'));
select is((pg_temp.pay(3)).state, 'authorized', 'and then the card is held');
select note_intent('pi_auth', '{"state": "cancelled"}');
select is((pg_temp.pay(3)).state, 'planned', 'a hold the bank drops is noticed');
select is(pg_temp.settle(), 1, 'and placed again');

-- Holds run out
update payments set capture_before = now() + interval '2 hours', tried_at = now() - interval '5 hours' where job_id = pg_temp.job(3);
create temp table before_renewal as select intent_ref from payments where job_id = pg_temp.job(3);
select private.advance_money();
select is(pg_temp.settle(), 2, 'a hold about to run out is replaced, and the old one let go');
select isnt((pg_temp.pay(3)).intent_ref, (select intent_ref from before_renewal), 'with a new one');
select is((pg_temp.pay(3)).state, 'authorized', 'without a gap');
update payments set capture_before = now() + interval '2 hours', tried_at = now() - interval '5 hours' where job_id = pg_temp.job(3);
select private.advance_money();
select pg_temp.settle('{"authorize": {"refused": "declined", "intent": "pi_no"}}');
select is((pg_temp.pay(3)).state, 'authorized', 'if the new one is refused, the old one still counts');
update payments set capture_before = now() - interval '1 minute' where job_id = pg_temp.job(3);
select private.advance_money();
select pg_temp.settle('{"authorize": {"refused": "declined"}}');
select is((pg_temp.pay(3)).state, 'failed', 'until it runs out');

-- Cancelling
select pg_temp.as_user('a');
select cancel_job(pg_temp.job(3), 'changed_mind');
select pg_temp.as_server();
select pg_temp.settle();
select is((pg_temp.pay(3)).state, 'cancelled', 'cancelling ends a failed payment');
select pg_temp.as_user('a');
select cancel_job(pg_temp.job(2), 'changed_mind');
select is(pg_temp.settle(), 1, 'cancelling lets the hold go');
select is((pg_temp.pay(2)).state, 'cancelled', 'and nothing is charged');
select pg_temp.as_server();
update settings set value = '5000' where key = 'late_cancel_fee_bps';
select pg_temp.booked(4, price => 3000);
select pg_temp.settle();
select pg_temp.as_user('a');
select cancel_job(pg_temp.job(4), 'changed_mind');
select pg_temp.settle();
select pg_temp.as_server();
select results_eq($$ select kind, state, cents from payments where job_id = pg_temp.job(4) $$, $$ values ('fee', 'captured', 1500) $$, 'a late cancellation can cost a share');
select is((pg_temp.earned(4, 'fee')).net_cents, 1500, 'all of it for the worker');
select pg_temp.booked(5, ahead => '30 hours');
select pg_temp.settle();
select pg_temp.as_user('a');
select cancel_job(pg_temp.job(5), 'changed_mind');
select pg_temp.settle();
select is((pg_temp.pay(5)).state, 'cancelled', 'an early one is free');
select pg_temp.as_server();
update settings set value = '0' where key = 'late_cancel_fee_bps';
select pg_temp.booked(6);
select pg_temp.as_user('a');
select cancel_job(pg_temp.job(6), 'changed_mind');
select pg_temp.settle();
select is((pg_temp.pay(6)).state, 'cancelled', 'cancelling while the hold is being placed still lets it go');
select pg_temp.as_server();
select pg_temp.booked(7);
select pg_temp.as_user('b');
select cancel_job(pg_temp.job(7), 'unwell');
select pg_temp.settle();
select pg_temp.as_server();
select is((select state from jobs where id = pg_temp.job(7)), 'open', 'when the worker leaves, the job is open again');
select is((pg_temp.pay(7)).state, 'cancelled', 'and the hold is let go');
select private.book(pg_temp.job(7), 'accept_offer', 'customer', pg_temp.id('e'), 4000, null, now() + interval '1 hour', 60);
select pg_temp.settle();
select is((select count(*)::int from payments where job_id = pg_temp.job(7) and state = 'authorized'), 1, 'the next worker gets a payment of their own');
select pg_temp.as_user('e');
select is((select count(*)::int from job_money(pg_temp.job(7))), 1, 'and sees only that one');
select pg_temp.as_user('a');
select cancel_job(pg_temp.job(7), 'changed_mind');
select pg_temp.as_server();
select pg_temp.settle();

-- Extras
select pg_temp.booked(10);
select pg_temp.settle();
select pg_temp.as_user('b');
select throws_ok($$ select ask_for_more(pg_temp.job(810), pg_temp.job(10), 'Haul the branches', '', 2000) $$, 'P0001', 'not_possible_now', 'no extras before the work starts');
select start_job(pg_temp.job(10));
select lives_ok($$ select ask_for_more(pg_temp.job(810), pg_temp.job(10), 'Haul the branches', 'More than the photo showed', 2000) $$, 'the worker asks for more');
select lives_ok($$ select ask_for_more(pg_temp.job(810), pg_temp.job(10), 'Haul the branches', 'More than the photo showed', 2000) $$, 'sending it twice is fine');
select throws_ok($$ select answer_extra(pg_temp.job(810), true, 2000) $$, '42501', 'not_your_job', 'a worker cannot approve their own extra');
select pg_temp.as_user('d');
select is((select count(*)::int from change_orders), 0, 'someone else cannot see it');
select throws_ok($$ select answer_extra(pg_temp.job(810), true, 2000) $$, '42501', 'not_your_job', 'or approve it');
select pg_temp.as_user('a');
select throws_ok($$ select answer_extra(pg_temp.job(810), true, 1000) $$, 'P0001', 'price_changed', 'the price must be the one shown');
select lives_ok($$ select answer_extra(pg_temp.job(810), true, 2000) $$, 'the customer approves');
select lives_ok($$ select answer_extra(pg_temp.job(810), true, 2000) $$, 'once, however often it is sent');
select is(pg_temp.settle(), 1, 'the extra gets its own hold');
select pg_temp.as_user('b');
select ask_for_more(pg_temp.job(811), pg_temp.job(10), 'Trim the hedge', '', 1500);
select pg_temp.as_user('a');
select answer_extra(pg_temp.job(811), false);
select throws_ok($$ select answer_extra(pg_temp.job(811), true, 1500) $$, 'P0001', 'not_possible_now', 'a declined extra stays declined');
select pg_temp.as_user('b');
select ask_for_more(pg_temp.job(812), pg_temp.job(10), 'Sweep the drive', '', 1000);
select pg_temp.as_user('a');
select answer_extra(pg_temp.job(812), true, 1000);
select pg_temp.settle('{"authorize": {"refused": "declined"}}');
select pg_temp.as_user('b');
select submit_job(pg_temp.job(10));
select pg_temp.settle();
select pg_temp.approved(10);
select is((select sum(net_cents)::int from earnings where job_id = pg_temp.job(10)), 5100, 'the job and the covered extra are paid');
select is((select state from job_parts where title = 'Sweep the drive'), 'cancelled', 'the one the card refused is not charged');

-- Fewer hours than agreed
select pg_temp.booked(11, price => 9000, hours => 3);
select pg_temp.settle();
select pg_temp.as_user('b');
select start_job(pg_temp.job(11));
select throws_ok($$ select submit_job(pg_temp.job(11), null, 4) $$, 'P0001', 'bad_hours', 'a worker cannot charge for more hours');
select submit_job(pg_temp.job(11), null, 2);
select pg_temp.settle();
select pg_temp.as_server();
select results_eq($$ select cents, held_cents from payments where job_id = pg_temp.job(11) $$, $$ values (6000, 9000) $$, 'the customer pays for the hours worked');
select pg_temp.as_user('a');
select request_fix(pg_temp.job(11), 'Missed the corner');
select pg_temp.as_user('b');
select submit_job(pg_temp.job(11));
select pg_temp.settle();
select is(pg_temp.ops(11, 'capture'), 1, 'going back to fix something is not charged again');
select pg_temp.approved(11);

-- Stages
select throws_ok($$ select pg_temp.booked(12, minutes => 2880) $$, 'P0001', 'needs_stages', 'work over more than a day is paid in stages');
create function pg_temp.stages(a int, b int) returns jsonb language sql as $$ select jsonb_build_array(
  jsonb_build_object('title', 'Tear out', 'cents', a, 'starts_at', now() + interval '1 hour'),
  jsonb_build_object('title', 'Rebuild', 'cents', b, 'starts_at', now() + interval '4 days')) $$;
select throws_ok($$ select pg_temp.booked(12, price => 50000, minutes => 8000, stages => pg_temp.stages(20000, 20000)) $$, 'P0001', 'bad_stages', 'stages add up to the price');
select pg_temp.booked(12, price => 50000, minutes => 8000, stages => pg_temp.stages(20000, 30000));
select is(pg_temp.settle(), 1, 'only the first stage is held now');
select pg_temp.as_user('b');
select start_job(pg_temp.job(12));
select throws_ok($$ select submit_stage(pg_temp.part('Rebuild')) $$, 'P0001', 'not_possible_now', 'the last stage is handed in with the job');
select lives_ok($$ select submit_stage(pg_temp.part('Tear out')) $$, 'a stage is handed in');
select throws_ok($$ select approve_stage(pg_temp.part('Tear out')) $$, '42501', 'not_your_job', 'its worker cannot approve it');
select pg_temp.settle();
select pg_temp.as_user('a');
select lives_ok($$ select approve_stage(pg_temp.part('Tear out')) $$, 'the customer can');
select pg_temp.settle();
select pg_temp.as_server();
select is((select net_cents from earnings where job_id = pg_temp.job(12)), 17000, 'and the worker is paid for it');
update payments set authorize_at = now() where job_id = pg_temp.job(12) and state = 'planned';
select private.advance_money();
select is(pg_temp.settle(), 1, 'the next stage is held when it is near');

-- Disputes
select pg_temp.as_user('b');
select submit_job(pg_temp.job(12));
select pg_temp.settle();
select pg_temp.as_user('a');
select dispute_job(pg_temp.job(12), 'The wall is not straight');
select throws_ok($$ select decide_dispute(pg_temp.job(12), 100, 'I decide this myself') $$, '42501', 'not_allowed', 'only staff decide');
select pg_temp.as_user('f');
select throws_ok($$ select decide_dispute(pg_temp.job(12), 100, 'Without a second factor') $$, '42501', 'not_allowed', 'and only with a second factor');
select pg_temp.as_user('f', 'aal2');
select throws_ok($$ select decide_dispute(pg_temp.job(12), 50001, 'More than was paid') $$, 'P0001', 'bad_amount', 'nobody gets back more than they paid');
select pg_temp.as_server();
insert into auth.users (id, email) values (pg_temp.id('9'), 'nine-pay@example.com');
insert into private.staff (user_id, role) values (pg_temp.id('9'), 'finance');
update settings set value = '20000' where key = 'second_approver_cents';
select pg_temp.as_user('f', 'aal2');
select is(decide_dispute(pg_temp.job(12), 40000, 'Photos show it is out of line'), 'waiting', 'a large amount waits for a second person');
select throws_ok($$ select decide_approval((staff_money() -> 'approvals' -> 0 ->> 'id')::uuid, true) $$, 'P0001', 'second_person_needed', 'who is not the first');
select pg_temp.as_server();
select is((select state from jobs where id = pg_temp.job(12)), 'disputed', 'and nothing has moved');
select pg_temp.as_user('9', 'aal2');
select lives_ok($$ select decide_approval((staff_money() -> 'approvals' -> 0 ->> 'id')::uuid, true) $$, 'part is given back once they agree');
select throws_ok($$ select decide_dispute(pg_temp.job(12), 40000, 'Photos show it is out of line') $$, '42501', 'not_allowed', 'the second person cannot start a dispute decision without that role');
select pg_temp.as_user('f', 'aal2');
select pg_temp.settle();
select pg_temp.as_server();
select results_eq($$ select p.cents, p.refunded_cents from payments p where p.job_id = pg_temp.job(12) order by p.cents $$,
  $$ values (20000, 10000), (30000, 30000) $$, 'the latest work first');
select is((select reversed_cents from earnings where job_id = pg_temp.job(12) and title = 'Tear out'), 8500, 'the worker''s share of what was already sent comes back');
select is(pg_temp.bal('worker_owes', 'b'), 0::bigint, 'and they owe nothing');
select is((select sum(cents)::int from refunds where state = 'sent' and customer_id = pg_temp.id('a')), 40000, 'the customer has the refund');
select isnt_empty($$ select 1 from private.audit_log where action = 'decide_dispute' $$, 'the decision is on record');

-- A dispute over work not charged yet
select pg_temp.booked(13);
select pg_temp.settle();
select pg_temp.as_user('b');
select start_job(pg_temp.job(13));
select pg_temp.as_user('a');
select dispute_job(pg_temp.job(13), 'They left half way through');
select pg_temp.as_user('f', 'aal2');
select is(decide_dispute(pg_temp.job(13), 1000, 'Agreed by both in the chat'), 'waiting', 'a small one waits too, soon after a large one to the same customer');
select pg_temp.as_user('9', 'aal2');
select decide_approval((staff_money() -> 'approvals' -> 0 ->> 'id')::uuid, true);
select pg_temp.as_server();
update settings set value = '1000000' where key = 'second_approver_cents';
select pg_temp.as_user('f', 'aal2');
select pg_temp.settle();
select pg_temp.as_server();
select results_eq($$ select state, cents, refunded_cents from payments where job_id = pg_temp.job(13) $$, $$ values ('captured', 3000, 0) $$, 'they are simply charged less');
select is(pg_temp.ops(13, 'refund'), 0, 'with no refund to wait for');

-- A worker who no longer has the money
select pg_temp.booked(14);
select pg_temp.worked(14);
select pg_temp.approved(14);
select is((pg_temp.earned(14)).state, 'sent', 'paid out');
select pg_temp.as_user('f', 'aal2');
select pg_temp.as_server(); update settings set value = '1000000' where key = 'second_approver_cents'; select pg_temp.as_user('f', 'aal2');
select refund_payment((pg_temp.pay(14)).id, 4000, 'Customer was right after all');
select pg_temp.as_server();
select is((select count(*)::int from claim_money((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key'))), 1,
  'the refund waits until the worker''s share has been asked back');
update private.money_ops set next_try_at = now() where state = 'waiting';
select pg_temp.settle('{"reverse": {"refused": "balance_insufficient"}}');
select is((select state from refunds where payment_id = (pg_temp.pay(14)).id), 'sent', 'the customer is refunded either way');
select is(pg_temp.bal('worker_owes', 'b'), 3400::bigint, 'and the worker owes it');
select pg_temp.as_user('b');
select is((select owed_cents from payout_status()), 3400::bigint, 'which they can see');
select pg_temp.as_server();
select pg_temp.booked(15, price => 10000);
select pg_temp.worked(15);
select pg_temp.approved(15);
select results_eq($$ select net_cents, offset_cents, sent_cents from earnings where job_id = pg_temp.job(15) $$, $$ values (8500, 3400, 5100) $$, 'it comes out of the next job');
select is(pg_temp.bal('worker_owes', 'b'), 0::bigint, 'and is settled');

-- A reversal still on its way is not taken a second time from the next job
select pg_temp.booked(31, ahead => '3 hours');
select pg_temp.booked(32, ahead => '5 hours');
update jobs set starts_at = now() - interval '32 minutes', ends_at = now() - interval '31 minutes' where id = pg_temp.job(32);
select pg_temp.worked(31);
select pg_temp.approved(31);
select pg_temp.worked(32);
select pg_temp.as_user('f', 'aal2');
select refund_payment((pg_temp.pay(31)).id, 4000, 'Customer was right after all');
select pg_temp.as_user('b');
select is((select owed_cents from payout_status()), 0::bigint, 'money on its way back is not shown as owed');
select pg_temp.as_user('a');
select approve_job(pg_temp.job(32));
select pg_temp.settle();
select pg_temp.as_server();
select results_eq($$ select offset_cents, sent_cents from earnings where job_id = pg_temp.job(32) $$, $$ values (0, 3400) $$, 'the next job is paid whole while the reversal is under way');
select is(pg_temp.bal('worker_owes', 'b'), 0::bigint, 'and one refund is repaid once');
select is((pg_temp.earned(31)).refunded_cents, 3400, 'the earning says what went back');

-- A refund that does not arrive
create function pg_temp.back(n int) returns refunds language sql security definer as $$ select r from refunds r where r.payment_id = (pg_temp.pay(n)).id $$;
grant execute on function pg_temp.back to public;
select note_refund_failed((pg_temp.back(31)).refund_ref, 'txn_back1');
select results_eq($$ select state from refunds where payment_id = (pg_temp.pay(31)).id $$, $$ values ('failed') $$, 'a refund the bank returns is not called sent');
select pg_temp.as_user('a');
select results_eq($$ select refunded_cents, unsent_cents from job_money(pg_temp.job(31)) $$, $$ values (0, 4000) $$, 'the customer sees it is still owed');
select throws_ok($$ select retry_refund((pg_temp.back(31)).id) $$, '42501', null, 'only staff send it again');
select pg_temp.as_user('f', 'aal2');
select retry_refund((pg_temp.back(31)).id);
select throws_ok($$ select retry_refund((pg_temp.back(31)).id) $$, 'P0001', 'not_possible_now', 'once at a time');
select pg_temp.settle();
select pg_temp.as_user('a');
select results_eq($$ select refunded_cents, unsent_cents from job_money(pg_temp.job(31)) $$, $$ values (4000, 0) $$, 'and it arrives');
select pg_temp.as_server();

-- Tips
select pg_temp.as_user('a');
select throws_ok($$ select tip_job(pg_temp.job(815), pg_temp.job(15), 60000) $$, 'P0001', 'bad_amount', 'a tip has a limit');
select tip_job(pg_temp.job(815), pg_temp.job(15), 1000);
select tip_job(pg_temp.job(815), pg_temp.job(15), 1000);
select pg_temp.settle();
select pg_temp.as_server();
select results_eq($$ select commission_cents, net_cents from earnings where kind = 'tip' $$, $$ values (0, 1000) $$, 'a tip goes to the worker whole, once');
select pg_temp.as_user('b');
select throws_ok($$ select tip_job(pg_temp.job(816), pg_temp.job(15), 1000) $$, '42501', 'not_your_job', 'a worker cannot tip themselves');
select pg_temp.as_server();

-- The customer goes to their bank
select pg_temp.booked(16);
select pg_temp.worked(16);
select pg_temp.as_server();
select note_bank_dispute('dp_1', (pg_temp.pay(16)).charge_ref, 4000, 1500, 'open', 'txn_dp1');
select pg_temp.approved(16);
select is((pg_temp.earned(16)).id, null, 'a payment the bank is taking back is not passed on');
select note_bank_dispute('dp_1', (pg_temp.pay(16)).charge_ref, 4000, 1500, 'won', 'txn_dp1', 'txn_dp1b');
select pg_temp.settle();
select is((pg_temp.earned(16)).state, 'sent', 'winning it pays the worker');
select is(pg_temp.bal('bank_disputes'), 0::bigint, 'and costs only the bank''s charge');
select pg_temp.booked(17);
select pg_temp.worked(17);
select pg_temp.approved(17);
select note_bank_dispute('dp_2', (pg_temp.pay(17)).charge_ref, 4000, 1500, 'open', 'txn_dp2');
select note_bank_dispute('dp_2', (pg_temp.pay(17)).charge_ref, 4000, 1500, 'lost', 'txn_dp2');
select note_bank_dispute('dp_2', (pg_temp.pay(17)).charge_ref, 4000, 1500, 'open', 'txn_dp2');
select is(pg_temp.bal('bank_disputes'), 4000::bigint, 'losing one after paying the worker is our loss, counted once');
select pg_temp.as_user('f', 'aal2');
select refund_payment((pg_temp.pay(17)).id, 1000, 'The work was never finished');
select pg_temp.as_server();
select pg_temp.settle();
select is(pg_temp.ops(17, 'refund'), 0, 'staff can take the worker''s share back without paying the customer twice');
select results_eq($$ select state, cents from refunds where payment_id = (pg_temp.pay(17)).id $$, $$ values ('by_bank', 1000) $$, 'because their bank already did');
select is(pg_temp.bal('bank_disputes'), 3000::bigint, 'which makes our loss smaller');
select pg_temp.as_user('f', 'aal2');
select throws_ok($$ select refund_payment((pg_temp.pay(17)).id, 3500, 'More than the bank returned') $$, 'P0001', 'bad_amount', 'and no further than that');
select pg_temp.as_server();
select throws_ok($$ select note_bank_dispute('dp_x', 'ch_unknown', 4000, 1500, 'open', 'txn_dpx') $$, 'P0002', 'unknown_charge', 'a message that comes before the payment is recorded is sent again');
select pg_temp.booked(30, ahead => '30 hours');
update jobs set starts_at = now() - interval '30 minutes', ends_at = now() - interval '29 minutes' where id = pg_temp.job(30);
select pg_temp.worked(30);
select pg_temp.as_server();
select note_bank_dispute('dp_3', (pg_temp.pay(30)).charge_ref, 1000, 1500, 'open', 'txn_dp3');
select note_bank_dispute('dp_3', (pg_temp.pay(30)).charge_ref, 1000, 1500, 'lost', 'txn_dp3');
select is((pg_temp.earned(30)).id, null, 'a dispute lost before the work is approved pays nobody yet');
create temp table held as select pg_temp.bal('held') as cents;
select pg_temp.approved(30);
select results_eq($$ select state, sent_cents from earnings where job_id = pg_temp.job(30) $$, $$ values ('sent', 3400) $$, 'the worker is paid in full once it is');
select is(pg_temp.bal('held') - (select cents from held), 4000::bigint, 'and nothing of it stays held');

-- Unpaid work
select pg_temp.booked(18, customer => 'd');
select pg_temp.settle();
select pg_temp.as_user('b');
select start_job(pg_temp.job(18));
select submit_job(pg_temp.job(18));
select pg_temp.settle('{"capture": {"refused": "gone"}, "authorize": {"refused": "declined"}}');
select pg_temp.as_server();
select is((pg_temp.pay(18)).state, 'failed', 'a hold that ran out before it was used is placed again, and can fail');
select throws_ok($$ select pg_temp.booked(19, customer => 'd', ahead => '5 hours') $$, 'P0001', 'unpaid', 'nobody books more while they owe for finished work');
select pg_temp.card('d', 'better');
select pg_temp.settle();
select is((pg_temp.pay(18)).state, 'captured', 'a new card pays it at once');

-- Provider trouble
select pg_temp.booked(20);
select pg_temp.settle('{"authorize": {"again": "no answer"}}');
select is((select state from private.money_ops where payment_id = (pg_temp.pay(20)).id), 'waiting', 'no answer means it is asked again');
update private.money_ops set tries = 9, next_try_at = now() where payment_id = (pg_temp.pay(20)).id;
select pg_temp.settle('{"authorize": {"again": "no answer"}}');
select is((select state from private.money_ops where payment_id = (pg_temp.pay(20)).id), 'stuck', 'until staff have to look');
select isnt_empty($$ select 1 from private.concerns where kind = 'money_stuck' $$, 'and they are told');
select pg_temp.as_user('f', 'aal2');
select retry_money(pg_temp.stuck());
select pg_temp.as_server();
select pg_temp.settle();
select is((pg_temp.pay(20)).state, 'authorized', 'a retry finishes it');
select pg_temp.as_user('a');
select cancel_job(pg_temp.job(20), 'changed_mind');
select pg_temp.as_server();
select pg_temp.settle();

-- Handing in again after a fix, and an extra whose hold ran out
select pg_temp.booked(33, price => 8000, hours => 4, ahead => '40 hours');
update jobs set starts_at = now() - interval '33 minutes', ends_at = now() - interval '32 minutes' where id = pg_temp.job(33);
select pg_temp.settle();
select pg_temp.as_user('b');
select start_job(pg_temp.job(33));
select ask_for_more(pg_temp.job(933), pg_temp.job(33), 'Second coat', '', 2000);
select ask_for_more(pg_temp.job(934), pg_temp.job(33), 'Second coat', '', 2000);
select pg_temp.as_user('a');
select answer_extra(pg_temp.job(934), true, 2000);
select pg_temp.settle();
select pg_temp.as_server();
update payments p set state = 'failed', problem = 'declined', intent_ref = null from job_parts x where x.id = p.part_id and x.kind = 'extra' and p.job_id = pg_temp.job(33);
select pg_temp.as_user('b');
select submit_job(pg_temp.job(33), null, 2);
select pg_temp.settle();
select results_eq($$ select kind, pays, part_state from job_money(pg_temp.job(33)) order by kind $$,
  $$ values ('extra', 'problem', 'submitted'), ('whole', 'paid', 'submitted') $$, 'an extra that was covered once is still owed when its hold is gone');
select pg_temp.as_user('a');
select request_fix(pg_temp.job(33), 'Please do the corner again');
select pg_temp.as_user('b');
select lives_ok($$ select submit_job(pg_temp.job(33), null, 2) $$, 'the same hours can be handed in again after a fix');
select pg_temp.as_server();
select is((select min(cents) from payments where job_id = pg_temp.job(33) and state = 'captured'), 4000, 'and the price stays what it was');
update payments set state = 'planned', goal = 'capture', problem = null where job_id = pg_temp.job(33) and state = 'failed';
select private.advance_money();
select pg_temp.settle();

-- A dispute part way through stages
select pg_temp.booked(34, price => 30000, minutes => 5000, ahead => '60 hours', stages => jsonb_build_array(
  jsonb_build_object('title', 'Stage one', 'cents', 10000, 'starts_at', to_char((now() + interval '60 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
  jsonb_build_object('title', 'Stage two', 'cents', 10000, 'starts_at', to_char((now() + interval '90 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
  jsonb_build_object('title', 'Stage three', 'cents', 10000, 'starts_at', to_char((now() + interval '120 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))));
update payments p set authorize_at = now() from job_parts x where x.id = p.part_id and x.title = 'Stage one';
update job_parts set starts_at = now() - interval '1 minute' where title = 'Stage one';
update jobs set starts_at = now() - interval '34 minutes', ends_at = now() - interval '33 minutes' where id = pg_temp.job(34);
select private.advance_money();
select pg_temp.settle();
create function pg_temp.stage(title text) returns uuid language sql security definer as $$ select id from job_parts p where p.job_id = pg_temp.job(34) and p.title = stage.title $$;
grant execute on function pg_temp.stage to public;
select pg_temp.as_user('b');
select start_job(pg_temp.job(34));
select submit_stage(pg_temp.stage('Stage one'));
select pg_temp.settle();
select submit_stage(pg_temp.stage('Stage two'));
select pg_temp.settle();
select pg_temp.as_server();
select results_eq($$ select x.state, p.state from payments p join job_parts x on x.id = p.part_id where p.job_id = pg_temp.job(34) order by x.starts_at $$,
  $$ values ('submitted', 'captured'), ('submitted', 'captured'), ('planned', 'planned') $$, 'a stage finished early is held and charged then');
select pg_temp.as_user('a');
select dispute_job(pg_temp.job(34), 'The second stage is not right');
select pg_temp.as_server();
update payments set authorize_at = now() where job_id = pg_temp.job(34);
select private.advance_money();
select pg_temp.settle();
select is((select p.state from payments p where p.part_id = pg_temp.stage('Stage three')), 'cancelled', 'a dispute never charges for a stage nobody started');
select pg_temp.as_user('b');
select is((select distinct worker_state from job_money(pg_temp.job(34))), 'none', 'nothing is on its way while it is looked at');
select pg_temp.as_user('f', 'aal2');
select decide_dispute(pg_temp.job(34), 5000, 'Half of the second stage was missing');
select pg_temp.settle();
select pg_temp.as_user('a');
select throws_ok($$ select dispute_job(pg_temp.job(34), 'I still do not agree with it') $$, 'P0001', 'already_decided', 'a decision is not disputed again');
select pg_temp.as_server();

-- A hold nobody can finish, and a customer who cannot pay
select pg_temp.booked(35, ahead => '45 hours');
update private.money_ops set state = 'stuck' where payment_id = (pg_temp.pay(35)).id;
select pg_temp.as_user('a');
select is((select pays from job_money(pg_temp.job(35))), 'stuck', 'the customer is told it is our trouble');
select pg_temp.as_server();
insert into private.money_ops (kind, card_id, ref) values ('forget_card', pg_temp.chosen('a'), 'one');
update private.money_ops set state = 'waiting' where payment_id = (pg_temp.pay(35)).id;
select is((select array_agg(o ->> 'kind') from claim_money((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key')) o), array['authorize'], 'a card is not forgotten while a hold still needs it');
update private.money_ops set next_try_at = now() where state = 'waiting';
select pg_temp.settle();

-- A job anyone can take keeps the fee the customer agreed to when they posted it
insert into jobs (id, customer_id, service_id, title, state, tier, pricing, price_cents, asked_cents, first_come, fee_cents, earliest, latest, city, in_state, zip, point, time_zone, sent_hash)
select pg_temp.job(36), pg_temp.id('a'), 't-pay', 'First come', 'open', 1, 'fixed', 4000, 4000, true, 300, now(), now() + interval '5 days', 'Ferndale', 'MI', '48220', z.point, 'America/New_York', 'x'
from private.zips z where z.zip = '48220';
update cards set removed_at = null where user_id = pg_temp.id('a');
insert into private.rate_counts (bucket, window_start, used) values ('declined:' || pg_temp.id('a'), now(), 99);
select pg_temp.as_user('b');
select throws_ok($$ select take_job(pg_temp.job(36), now() + interval '80 hours', 4000) $$, 'P0001', 'job_gone', 'a worker is not told that the customer''s card keeps failing');
select pg_temp.as_server();
delete from private.rate_counts where bucket = 'declined:' || pg_temp.id('a');
select pg_temp.as_user('b');
select take_job(pg_temp.job(36), now() + interval '80 hours', 4000);
select pg_temp.as_server();
select results_eq($$ select cents, fee_cents from payments where job_id = pg_temp.job(36) $$, $$ values (4300, 300) $$, 'the fee is the one from when it was posted');
select pg_temp.as_user('b');
select cancel_job(pg_temp.job(36), 'schedule');
select pg_temp.as_server();
select is((select fee_cents from jobs where id = pg_temp.job(36)), 300, 'and stays when it goes back to other people');

-- Cards again
select pg_temp.booked(21, ahead => '20 hours');
select pg_temp.as_user('a');
select throws_ok($$ select remove_card(pg_temp.chosen('a')) $$, 'P0001', 'card_in_use', 'the only card stays while a job needs it');
select throws_ok($$ select choose_card(pg_temp.chosen('d')) $$, 'P0001', 'not_possible_now', 'nobody uses another member''s card');
select remove_card(pg_temp.chosen('d'));
select isnt(pg_temp.chosen('d'), null, 'or removes it');
select pg_temp.as_server();
select pg_temp.card('a', 'two');
select pg_temp.as_user('a');
select remove_card(pg_temp.chosen('a'));
select is((select last4 from cards where chosen), '4242', 'removing one falls back to the other');
select pg_temp.as_server();
select save_card(pg_temp.id('b'), '{"method": "pm_shared", "fingerprint": "print_one", "brand": "visa", "last4": "4242", "exp_month": 1, "exp_year": 2030}');
select throws_ok($$ select pg_temp.booked(22, ahead => '9 hours') $$, 'P0001', 'shared_card', 'two accounts with one card cannot book each other');

-- Pro
select pg_temp.as_user('e');
select throws_ok($$ select * from my_months() $$, '42501', 'pro_required', 'analytics are for Pro');
select throws_ok($$ select * from my_clients() $$, '42501', 'pro_required', 'so is the client list');
select throws_ok($$ insert into offer_templates (name, message) values ('Hi', 'Hello') $$, '42501', null, 'and templates');
select throws_ok($$ insert into memberships values (auth.uid(), now() + interval '1 year', 'x', true) $$, '42501', null, 'nobody grants themselves Pro');
select throws_ok($$ select save_membership(auth.uid(), now() + interval '1 year', 'x', true) $$, '42501', null, 'in any way');
select pg_temp.as_server();
create temp table ranking as select array_agg(worker_id order by ord) as ids from find_workers('48220', 't-pay') with ordinality f(worker_id, a, b, c, d, e, f, g, h, i, j, ord);
select save_membership(pg_temp.id('e'), now() + interval '30 days', 'app_store', true);
select is((select array_agg(worker_id order by ord) from find_workers('48220', 't-pay') with ordinality f(worker_id, a, b, c, d, e, f, g, h, i, j, ord)),
  (select ids from ranking), 'Pro does not change the order of search results');
select pg_temp.booked(23, worker => 'e', ahead => '2 hours');
select pg_temp.worked(23, 'e');
select pg_temp.approved(23);
select is((pg_temp.earned(23)).commission_cents, 320, 'Pro pays 8 percent');
select pg_temp.as_user('e');
select lives_ok($$ insert into offer_templates (name, message) values ('Hi', 'Hello, I can be there today') $$, 'Pro members keep templates');
select is((select jobs from my_clients()), 1, 'and see their clients');
select is((select net_cents from my_months() order by month desc limit 1), 3680::bigint, 'and their months');
select pg_temp.as_user('b');
select is((select count(*)::int from offer_templates), 0, 'templates are private');
select is((select count(*)::int from memberships), 0, 'so are memberships');
select pg_temp.as_server();
update jobs set state_since = now() - interval '100 days' where id in (pg_temp.job(23), pg_temp.job(16));
select pg_temp.as_user('e');
select is((select count(*)::int from jobs where id = pg_temp.job(23)), 1, 'Pro keeps old jobs');
select pg_temp.as_user('b');
select is((select count(*)::int from jobs where id = pg_temp.job(16)), 0, 'without it, jobs older than 90 days are hidden');
select is((select count(*)::int from earnings where job_id = pg_temp.job(16)), 1, 'but never the money');
select pg_temp.as_user('a');
select is((select count(*)::int from jobs where id = pg_temp.job(16)), 1, 'or anything from the customer');
select pg_temp.as_server();
select save_membership(pg_temp.id('e'));
select is(private.commission_for(pg_temp.id('e')), 1500, 'when Pro ends, so does the lower rate');

-- Mileage and expenses
select pg_temp.as_user('b');
insert into expenses (on_day, kind, miles, note) values ('2026-12-01', 'miles', 12.4, 'To the job');
select throws_ok($$ insert into expenses (on_day, kind, miles, cents) values ('2026-12-01', 'miles', 1, 100) $$, '23514', null, 'an entry is miles or money, not both');
select pg_temp.as_user('a');
select is((select count(*)::int from expenses), 0, 'expenses are private');
select pg_temp.as_server();

-- The daily check against the provider
create function pg_temp.check_day(lines jsonb) returns int language sql as $$
  select reconcile((select decrypted_secret from vault.decrypted_secrets where name = 'sender_key'), (now() at time zone 'UTC')::date, lines) $$;
create temp table provider_lines as
  select jsonb_agg(jsonb_build_object('ref', ref, 'kind', 'x', 'cents', cents, 'at', now())) as lines
  from (select t.provider_ref as ref, sum(e.cents) as cents from private.ledger_txns t join private.ledger_entries e on e.txn_id = t.id where e.account = 'processor' group by 1) l;
select is(pg_temp.check_day((select lines from provider_lines)), 0, 'the ledger matches the provider line by line');
select is(pg_temp.check_day((select lines || jsonb_build_array(jsonb_build_object('ref', 'txn_new', 'kind', 'charge', 'cents', 5, 'at', now())) from provider_lines)), 1,
  'a line we do not have is reported');
select is(pg_temp.check_day((select lines - 0 from provider_lines)), 1, 'so is one the provider does not have');
select is(pg_temp.check_day((select lines || jsonb_build_array(jsonb_build_object('ref', 'txn_po', 'kind', 'payout', 'cents', -500, 'at', now())) from provider_lines)), 0,
  'money moved to our bank is recorded');
select is(pg_temp.bal('bank'), 500::bigint, 'in the ledger too');

-- The ledger itself
select is((select sum(cents)::int from private.ledger_entries), 0, 'everything adds up to zero');
select is_empty($$ select txn_id from private.ledger_entries group by 1 having sum(cents) <> 0 $$, 'and so does every transaction');
select is(pg_temp.bal('worker_payable'), -(select coalesce(sum(net_cents - offset_cents), 0) from earnings where state = 'waiting')::bigint, 'what we owe workers is what their earnings say');
select throws_ok($$ update private.ledger_entries set cents = 1 $$, '42501', 'append_only', 'history cannot be changed');
select throws_ok($$ delete from private.ledger_txns $$, '42501', 'append_only', 'or removed');
select throws_ok($$ select private.post('x', 'x', null, null, null, '{"held": 5}') $$, '23514', 'ledger_not_balanced', 'or made not to balance');

select * from finish();
rollback;
