-- Cards, payments, the ledger, earnings, refunds, disputes, and Pro.
--
-- How money moves: the database decides, and private.money_ops lists what the payment provider must be asked to do.
-- The "pay" Edge Function takes from that list, asks the provider, and reports back to finish_money(). Nothing else moves money.
-- Each payment has a goal (hold, capture, void) and a state. advance_payment() asks for the next step between the two.

insert into public.settings (key, value, about) values
  ('late_cancel_hours', '24', 'A customer who cancels this many hours or less before the start is cancelling late.'),
  ('late_cancel_fee_bps', '0', 'Share of the price charged for cancelling late, in basis points. It all goes to the worker. Zero turns it off.'),
  ('no_show_fee_bps', '0', 'Share of the price charged when the customer is not there, in basis points. It all goes to the worker. Zero turns it off.'),
  ('cancel_fee_max_cents', '5000', 'The most a cancellation or no-show can cost.'),
  ('new_worker_jobs', '3', 'Paid jobs before a worker''s money stops waiting.'),
  ('new_worker_hold_hours', '72', 'Hours a new worker''s money waits after a job is approved.'),
  ('payout_change_hold_hours', '72', 'Hours payouts pause after a worker changes where they are paid.'),
  ('tip_max_cents', '50000', 'The largest tip.'),
  ('tip_days', '30', 'Days after a job when it can still be tipped.'),
  ('free_history_days', '90', 'Days of finished jobs a worker sees without Pro. Earnings records are never limited.'),
  ('pro_monthly_cents', '1999', 'Pro price each month. The App Store and Google Play products must be set to the same price.');
insert into public.settings (key, value, about, shown) values
  ('cards_per_day', '5', 'Cards one member can add in a day.', false),
  ('declines_per_day', '6', 'Declined payments in a day before a member cannot book.', false);

-- Who has Pro. How it is kept up to date is near the end.
create table public.memberships (
  user_id uuid primary key references auth.users on delete cascade,
  until timestamptz not null,
  store text not null,
  renews boolean not null,
  checked_at timestamptz not null default now()
);
alter table public.memberships enable row level security;
create policy "members read their membership" on public.memberships for select to authenticated using (user_id = (select auth.uid()));
grant select on public.memberships to authenticated, service_role;

create function private.is_pro(member uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select exists (select 1 from public.memberships m where m.user_id = member and m.until > now()));
end $$;
create function public.am_pro() returns boolean
language sql stable security definer set search_path = '' as $$ select private.is_pro(auth.uid()) $$;

-- Cards ----------------------------------------------------------------------------------------

create table private.payers (
  user_id uuid primary key references auth.users on delete restrict,
  customer_ref text not null unique
);
alter table private.payers enable row level security;

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete restrict,
  method_ref text not null unique,
  -- The same for one card however often it is added. Used to spot people booking themselves.
  fingerprint text not null,
  brand text not null,
  last4 text not null check (last4 ~ '^[0-9]{4}$'),
  exp_month int not null,
  exp_year int not null,
  wallet text check (wallet in ('apple_pay', 'google_pay')),
  -- The one that pays.
  chosen boolean not null default false,
  added_at timestamptz not null default now(),
  removed_at timestamptz
);
create unique index one_chosen_card on public.cards (user_id) where chosen and removed_at is null;
create index on public.cards (user_id);
create index on public.cards (fingerprint);
alter table public.cards enable row level security;
create policy "members read their cards" on public.cards for select to authenticated using (user_id = (select auth.uid()));
grant select (id, user_id, brand, last4, exp_month, exp_year, wallet, chosen, added_at, removed_at) on public.cards to authenticated;

create function private.can_pay(member uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return (
  select exists (select 1 from public.cards c where c.user_id = member and c.chosen and c.removed_at is null));
end $$;

-- Nobody books without a card that can pay, or books themselves through a second account.
create function private.check_payer(customer uuid, worker uuid default null) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_pay(customer) then perform private.fail('card_required'); end if;
  if (select coalesce(sum(r.used), 0) from private.rate_counts r where r.bucket = 'declined:' || customer and r.window_start > now() - interval '1 day')
    >= private.setting_int('declines_per_day') then
    perform private.fail('too_many_declines');
  end if;
  if exists (select 1 from public.payments p where p.customer_id = customer and p.state = 'failed' and p.goal = 'capture' and p.kind <> 'tip') then
    perform private.fail('unpaid');
  end if;
  if exists (select 1 from public.cards a join public.cards b on b.fingerprint = a.fingerprint where a.user_id = customer and b.user_id = worker) then
    perform private.fail('shared_card');
  end if;
end $$;

-- What a job costs, in parts -------------------------------------------------------------------

-- An ordinary job has one part. Work over several days has a part for each stage, and each approved extra adds one.
create table public.job_parts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs on delete restrict,
  kind text not null check (kind in ('whole', 'stage', 'extra')),
  title text not null,
  cents int not null check (cents > 0),
  starts_at timestamptz not null,
  state text not null default 'planned' check (state in ('planned', 'submitted', 'fixing', 'approved', 'cancelled')),
  submitted_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index on public.job_parts (job_id, starts_at);
create index on public.job_parts (submitted_at) where state = 'submitted';
alter table public.job_parts enable row level security;
-- Workers read theirs through job_money(), which leaves out what an earlier worker had agreed.
create policy "customers read their job's parts" on public.job_parts for select to authenticated using (exists (
  select 1 from public.jobs j where j.id = job_id and j.customer_id = (select auth.uid())));
grant select on public.job_parts to authenticated, service_role;

create table public.payments (
  -- A tip's ID is chosen by the phone, so sending it twice pays once.
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs on delete restrict,
  part_id uuid references public.job_parts on delete restrict,
  kind text not null check (kind in ('work', 'tip', 'fee')),
  customer_id uuid not null references auth.users on delete restrict,
  worker_id uuid not null references auth.users on delete restrict,
  -- What the customer pays in all, and how much of it is our customer fee.
  cents int not null check (cents > 0),
  fee_cents int not null default 0 check (fee_cents between 0 and cents),
  commission_bps int not null check (commission_bps between 0 and 10000),
  goal text not null default 'hold' check (goal in ('hold', 'capture', 'void')),
  state text not null default 'planned' check (state in ('planned', 'authorized', 'failed', 'captured', 'cancelled')),
  authorize_at timestamptz not null,
  -- The provider's own deadline for this card. Never assumed.
  capture_before timestamptz,
  held_cents int,
  card_id uuid references public.cards on delete restrict,
  intent_ref text unique,
  charge_ref text unique,
  problem text check (problem in ('declined', 'funds', 'expired', 'authenticate', 'no_card', 'card_gone')),
  tries int not null default 0,
  tried_at timestamptz,
  paid_at timestamptz,
  refunded_cents int not null default 0 check (refunded_cents between 0 and cents),
  -- A referral reward sent back to the card. It comes out of our pocket, never the worker's.
  rewarded_cents int not null default 0 check (rewarded_cents between 0 and cents - refunded_cents),
  -- The customer's bank is taking it back, or has.
  bank_dispute text check (bank_dispute in ('open', 'won', 'lost')),
  created_at timestamptz not null default now()
);
create index on public.payments (job_id);
create index on public.payments (part_id);
create index on public.payments (customer_id, created_at desc);
create index on public.payments (paid_at);
create index on public.payments (worker_id);
create index on public.payments (card_id);
create index on public.payments (authorize_at) where state = 'planned';
create index on public.payments (capture_before) where state = 'authorized';
alter table public.payments enable row level security;
create policy "customers read their payments" on public.payments for select to authenticated using (customer_id = (select auth.uid()));
grant select (id, job_id, part_id, kind, customer_id, cents, fee_cents, goal, state, authorize_at, card_id, problem, paid_at, refunded_cents, rewarded_cents, created_at)
  on public.payments to authenticated;

create table public.earnings (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique references public.payments on delete restrict,
  job_id uuid not null references public.jobs on delete restrict,
  worker_id uuid not null references auth.users on delete restrict,
  kind text not null check (kind in ('work', 'tip', 'fee')),
  title text not null,
  -- The work, our commission, and what is left for the worker.
  gross_cents int not null check (gross_cents >= 0),
  commission_cents int not null check (commission_cents >= 0),
  net_cents int not null check (net_cents >= 0),
  -- Kept back to repay an earlier refund, and taken back after it was sent.
  offset_cents int not null default 0 check (offset_cents between 0 and net_cents),
  sent_cents int not null default 0,
  reversed_cents int not null default 0 check (reversed_cents between 0 and sent_cents),
  -- The worker's share of refunds decided after it was sent. They keep net_cents less this.
  refunded_cents int not null default 0 check (refunded_cents between 0 and net_cents),
  state text not null default 'waiting' check (state in ('waiting', 'sent')),
  available_at timestamptz not null,
  earned_at timestamptz not null default now(),
  sent_at timestamptz,
  transfer_ref text unique,
  check (net_cents = gross_cents - commission_cents)
);
create index on public.earnings (worker_id, earned_at desc);
create index on public.earnings (job_id);
create index on public.earnings (available_at) where state = 'waiting';
alter table public.earnings enable row level security;
create policy "workers read their earnings" on public.earnings for select to authenticated using (worker_id = (select auth.uid()));
grant select (id, job_id, worker_id, kind, title, gross_cents, commission_cents, net_cents, offset_cents, sent_cents, reversed_cents, refunded_cents, state,
  available_at, earned_at, sent_at) on public.earnings to authenticated;

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments on delete restrict,
  customer_id uuid not null references auth.users on delete restrict,
  cents int not null check (cents > 0),
  -- by_bank: their bank had already given it back.
  state text not null default 'sending' check (state in ('sending', 'sent', 'failed', 'by_bank')),
  refund_ref text unique,
  by_staff uuid,
  reward boolean not null default false,
  at timestamptz not null default now()
);
create index on public.refunds (payment_id);
create index on public.refunds (customer_id);
alter table public.refunds enable row level security;
create policy "customers read their refunds" on public.refunds for select to authenticated using (customer_id = (select auth.uid()));
grant select (id, payment_id, customer_id, cents, state, reward, at) on public.refunds to authenticated;

-- Ledger ---------------------------------------------------------------------------------------

-- Double entry, in cents. Debits are positive and credits negative, so every transaction adds up to zero.
create table private.ledger_txns (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  -- What caused it. The same cause is never recorded twice.
  source text not null unique,
  payment_id uuid references public.payments on delete restrict,
  -- The line it should match in the provider's own balance history.
  provider_ref text
);
create index on private.ledger_txns (payment_id);
create index on private.ledger_txns (provider_ref);
create index on private.ledger_txns (at);
create table private.ledger_entries (
  id bigint generated always as identity primary key,
  txn_id bigint not null references private.ledger_txns on delete restrict,
  account text not null check (account in (
    'processor',       -- our balance at the payment provider
    'bank',            -- money moved to our own bank account
    'held',            -- paid by customers and not yet decided
    'worker_payable',  -- decided for a worker and not yet sent
    'worker_owes',     -- owed back to us by a worker
    'commission', 'customer_fees',
    'rewards',         -- what referral rewards cost us
    'processing_costs', 'bank_disputes', 'adjustments')),
  member_id uuid,
  cents bigint not null check (cents <> 0),
  check ((account in ('worker_payable', 'worker_owes')) = (member_id is not null))
);
create index on private.ledger_entries (txn_id);
create index on private.ledger_entries (account, member_id);
alter table private.ledger_txns enable row level security;
alter table private.ledger_entries enable row level security;
create trigger append_only before update or delete on private.ledger_txns for each row execute function private.refuse_change();
create trigger append_only before update or delete on private.ledger_entries for each row execute function private.refuse_change();
create trigger append_only_truncate before truncate on private.ledger_txns for each statement execute function private.refuse_change();
create trigger append_only_truncate before truncate on private.ledger_entries for each statement execute function private.refuse_change();

create function private.check_balanced() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select sum(e.cents) from private.ledger_entries e where e.txn_id = new.txn_id) <> 0 then
    raise exception 'ledger_not_balanced' using errcode = '23514';
  end if;
  return null;
end $$;
create constraint trigger balanced after insert on private.ledger_entries deferrable initially deferred
  for each row execute function private.check_balanced();

-- entries: {"processor": 100, "held": -100}. Zero amounts are left out. Returns false when this cause was already recorded.
create function private.post(kind text, source text, payment uuid, provider_ref text, member uuid, entries jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare txn bigint;
begin
  if (select sum(v::bigint) from jsonb_each_text(entries) e(k, v)) <> 0 then
    raise exception 'ledger_not_balanced' using errcode = '23514';
  end if;
  if not exists (select 1 from jsonb_each_text(entries) e(k, v) where v::bigint <> 0) then return true; end if;
  insert into private.ledger_txns (kind, source, payment_id, provider_ref) values (post.kind, post.source, payment, post.provider_ref)
  on conflict on constraint ledger_txns_source_key do nothing returning id into txn;
  if txn is null then return false; end if;
  insert into private.ledger_entries (txn_id, account, member_id, cents)
  select txn, k, case when k in ('worker_payable', 'worker_owes') then member end, v::bigint
  from jsonb_each_text(entries) e(k, v) where v::bigint <> 0;
  return true;
end $$;

create function private.balance(of_account text, member uuid default null) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.cents), 0)::bigint from private.ledger_entries e where e.account = of_account and (member is null or e.member_id = member)
$$;

-- What to ask the provider ---------------------------------------------------------------------

create table private.money_ops (
  -- Also the key that stops the provider doing it twice.
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('authorize', 'capture', 'void', 'transfer', 'reverse', 'refund', 'forget_card', 'pause_payouts', 'resume_payouts')),
  payment_id uuid references public.payments on delete restrict,
  earning_id uuid references public.earnings on delete restrict,
  refund_id uuid references public.refunds on delete restrict,
  card_id uuid references public.cards on delete restrict,
  cents int,
  -- The provider's record it acts on, when that is not the payment's current one.
  ref text,
  -- Waits until this one is finished, either way.
  after_op uuid references private.money_ops on delete restrict,
  state text not null default 'waiting' check (state in ('waiting', 'done', 'refused', 'stuck')),
  tries int not null default 0,
  next_try_at timestamptz not null default now(),
  problem text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
-- One thing at a time for each payment and each earning. A payment is captured at most once.
create unique index one_payment_op on private.money_ops (payment_id) where state in ('waiting', 'stuck') and kind in ('authorize', 'capture', 'void');
create unique index one_capture on private.money_ops (payment_id) where kind = 'capture' and state <> 'refused';
create unique index one_earning_op on private.money_ops (earning_id) where state in ('waiting', 'stuck');
create unique index one_transfer on private.money_ops (earning_id) where kind = 'transfer' and state <> 'refused';
create unique index one_refund on private.money_ops (refund_id) where state in ('waiting', 'stuck');
create index on private.money_ops (next_try_at) where state = 'waiting';
create index on private.money_ops (payment_id);
create index on private.money_ops (card_id);
create index on private.money_ops (after_op);
create index on private.money_ops (earning_id);
create index on private.money_ops (refund_id);
alter table private.money_ops enable row level security;

-- What a worker owes us that is not already on its way back.
create function private.still_owed(worker uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select greatest(private.balance('worker_owes', worker) - (select coalesce(sum(o.cents), 0) from private.money_ops o
    join public.earnings e on e.id = o.earning_id where e.worker_id = worker and o.kind = 'reverse' and o.state in ('waiting', 'stuck')), 0)::bigint
$$;

create function private.on_money_op() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.wake('pay');
  return null;
end $$;
create trigger wake_pay after insert on private.money_ops for each statement execute function private.on_money_op();
select cron.schedule('retry-money', '* * * * *', $$
  select private.wake('pay') where exists (select 1 from private.money_ops where state = 'waiting' and next_try_at <= now())
$$);

create function private.payment_busy(payment uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.money_ops o where o.payment_id = payment and o.state in ('waiting', 'stuck')
    and o.kind in ('authorize', 'capture', 'void'))
$$;

-- Payments: from goal to state -----------------------------------------------------------------

create function private.mail(member uuid, subject text, body text) returns void
language sql security definer set search_path = '' as $$
  insert into private.outbox (channel, recipient, subject, body)
  select 'email', u.email, mail.subject, mail.body from auth.users u where u.id = member and u.email is not null
$$;

create function private.payment_changed(p public.payments) returns void
language sql security definer set search_path = '' as $$
  select private.ping(p.customer_id, 'money', p.job_id), private.ping(p.worker_id, 'money', p.job_id)
$$;

-- Asks for the next step, if there is one and nothing is under way.
create function private.advance_payment(payment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
  card uuid;
begin
  select * into p from public.payments where id = payment for update;
  if private.payment_busy(payment) then return; end if;
  if p.goal = 'void' then
    if p.state in ('authorized', 'failed') and p.intent_ref is not null then
      insert into private.money_ops (kind, payment_id, ref) values ('void', payment, p.intent_ref);
    elsif p.state in ('planned', 'failed') then
      update public.payments set state = 'cancelled', problem = null where id = payment;
      perform private.payment_changed(p);
    end if;
  elsif p.goal = 'capture' and p.state = 'authorized' then
    insert into private.money_ops (kind, payment_id, cents, ref) values ('capture', payment, p.cents, p.intent_ref);
  elsif p.state = 'planned' and (p.goal = 'capture' or p.authorize_at <= now()) then
    select c.id into card from public.cards c where c.user_id = p.customer_id and c.chosen and c.removed_at is null;
    if card is null then
      perform private.payment_refused(p, 'no_card', null);
    else
      insert into private.money_ops (kind, payment_id, cents, card_id) values ('authorize', payment, p.cents, card);
    end if;
  end if;
end $$;

create function private.payment_refused(p public.payments, why text, intent text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  known text := case when why in ('declined', 'funds', 'expired', 'authenticate', 'no_card', 'card_gone') then why else 'declined' end;
begin
  update public.payments set state = 'failed', problem = known, intent_ref = intent, tries = tries + 1, tried_at = now(), capture_before = null
  where id = p.id;
  -- Counted by private.check_payer.
  if known not in ('authenticate', 'card_gone') then perform private.within_limit('declined:' || p.customer_id, 1, '1 hour'); end if;
  select * into j from public.jobs where id = p.job_id;
  if p.tries = 4 and p.goal = 'capture' and p.kind <> 'tip' then
    insert into private.concerns (kind, member_id, job_id, detail) values ('unpaid', p.customer_id, p.job_id, p.cents || ' cents for finished work');
  end if;
  if p.tries = 0 and p.goal <> 'void' then
    perform private.notify(p.customer_id, 'jobs', private.job_name(j), 'Your payment needs attention.', '/job/' || p.job_id, pressing => true);
    perform private.mail(p.customer_id, 'Your payment needs attention',
      'We could not set up a payment for a job on I''ll Do It.' || E'\n\n'
      || case when p.kind = 'work' and j.state in ('booked', 'en_route') then 'The work cannot start until this is fixed. ' else '' end
      || 'Open the app and go to the job to fix it. We never ask for card details by email.');
  end if;
  perform private.payment_changed(p);
end $$;

create function private.payment_held(p public.payments, intent text, before timestamptz, cents int, card uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- A renewed hold replaces the old one, which is then let go.
  if p.intent_ref is distinct from intent and p.intent_ref is not null then
    insert into private.money_ops (kind, ref) values ('void', p.intent_ref);
  end if;
  update public.payments x set state = 'authorized', intent_ref = intent, capture_before = before, held_cents = payment_held.cents,
    card_id = coalesce(card, x.card_id), problem = null, tries = 0, tried_at = now()
  where x.id = p.id;
  perform private.payment_changed(p);
end $$;

create function private.payment_captured(p public.payments, charge text, cost int, entry text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p.state = 'captured' then return; end if;
  update public.payments set state = 'captured', charge_ref = charge, paid_at = now(), problem = null where id = p.id;
  perform private.post('capture', 'capture:' || p.id, p.id, entry, null, jsonb_build_object('processor', p.cents, 'held', -p.cents));
  perform private.post('processing_cost', 'cost:' || p.id, p.id, entry, null, jsonb_build_object('processing_costs', cost, 'processor', -cost));
  perform private.release(p.id);
  perform private.payment_changed(p);
end $$;

-- How what is left of a payment divides. A refund comes out of the work first, and our customer fee last.
create function private.division(p public.payments, out gross int, out fee int, out commission int, out net int)
language sql immutable set search_path = '' as $$
  select g.gross, p.cents - p.refunded_cents - g.gross, c.commission, g.gross - c.commission
  from (select greatest(p.cents - p.fee_cents - p.refunded_cents, 0) as gross) g,
    lateral (select ((g.gross::bigint * p.commission_bps + 5000) / 10000)::int as commission) c
$$;

-- Money to workers -----------------------------------------------------------------------------

create table private.payout_accounts (
  user_id uuid primary key references auth.users on delete restrict,
  account_ref text not null unique,
  ready boolean not null default false,
  -- True when the provider needs something from the worker.
  needs_more boolean not null default true,
  bank_last4 text,
  -- Changes when the worker changes where they are paid.
  bank_key text,
  hold_until timestamptz,
  -- The provider has been told to stop sending this worker's balance to their bank.
  paused boolean not null default false,
  checked_at timestamptz not null default now()
);
alter table private.payout_accounts enable row level security;

-- Money the provider has sent on to the worker's own bank.
create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references auth.users on delete restrict,
  cents int not null check (cents > 0),
  state text not null check (state in ('on_the_way', 'paid', 'failed')),
  arrives_on date,
  payout_ref text not null unique,
  at timestamptz not null default now()
);
create index on public.payouts (worker_id, at desc);
alter table public.payouts enable row level security;
create policy "workers read their payouts" on public.payouts for select to authenticated using (worker_id = (select auth.uid()));
grant select (id, worker_id, cents, state, arrives_on, at) on public.payouts to authenticated;

-- Turns a captured payment into the worker's money, once the work it pays for is approved.
create function private.release(payment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
  d record;
  kept int;
  earned uuid;
  label text;
  wait interval := '0';
begin
  select * into p from public.payments where id = payment for update;
  if p.state <> 'captured' or p.bank_dispute = 'open' or exists (select 1 from public.earnings e where e.payment_id = payment) then return; end if;
  if p.kind = 'work' and not exists (select 1 from public.job_parts x where x.id = p.part_id and x.state = 'approved') then return; end if;
  d := private.division(p);
  perform private.post('release', 'release:' || payment, payment, null, p.worker_id, jsonb_build_object(
    'held', d.gross + d.fee, 'worker_payable', -d.net, 'commission', -d.commission, 'customer_fees', -d.fee));
  if d.gross = 0 then return; end if;
  if (select count(distinct e.job_id) from public.earnings e where e.worker_id = p.worker_id and e.kind = 'work' and e.job_id <> p.job_id)
    < private.setting_int('new_worker_jobs') then
    wait := make_interval(hours => private.setting_int('new_worker_hold_hours'));
  end if;
  -- An earlier refund the worker still owes comes out first. One at a time, so two payments cannot both repay it.
  perform pg_advisory_xact_lock(hashtextextended('owes:' || p.worker_id, 0));
  kept := least(private.still_owed(p.worker_id), d.net);
  select case p.kind when 'tip' then 'Tip' when 'fee' then 'Cancellation' else x.title end into label
  from public.jobs j left join public.job_parts x on x.id = p.part_id where j.id = p.job_id;
  insert into public.earnings (payment_id, job_id, worker_id, kind, title, gross_cents, commission_cents, net_cents, offset_cents, available_at)
  values (payment, p.job_id, p.worker_id, p.kind, label, d.gross, d.commission, d.net, kept, now() + wait) returning id into earned;
  perform private.post('repay', 'repay:' || earned, payment, null, p.worker_id, jsonb_build_object('worker_payable', kept, 'worker_owes', -kept));
  perform private.advance_earning(earned);
end $$;

create function private.advance_earning(earning uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.earnings;
  p public.payments;
  due int;
begin
  select * into e from public.earnings where id = earning for update;
  if e.state <> 'waiting' or e.available_at > now() or exists (
    select 1 from private.money_ops o where o.earning_id = earning and o.state in ('waiting', 'stuck')) then return; end if;
  select * into p from public.payments where id = e.payment_id;
  if p.bank_dispute = 'open' or exists (select 1 from public.jobs j where j.id = e.job_id and j.state = 'disputed') then return; end if;
  due := e.net_cents - e.offset_cents;
  if due = 0 then
    update public.earnings set state = 'sent', sent_at = now() where id = earning;
  elsif exists (select 1 from private.payout_accounts a where a.user_id = e.worker_id and a.ready and coalesce(a.hold_until, now()) <= now()) then
    insert into private.money_ops (kind, earning_id, cents, ref) values ('transfer', earning, due, p.charge_ref);
  end if;
end $$;

-- Refunds --------------------------------------------------------------------------------------

-- When a customer goes to their bank instead of us. We carry the loss unless staff decide otherwise.
create table private.bank_disputes (
  dispute_ref text primary key,
  payment_id uuid not null references public.payments on delete restrict,
  cents int not null,
  state text not null check (state in ('open', 'won', 'lost')),
  at timestamptz not null default now()
);
create index on private.bank_disputes (payment_id);
alter table private.bank_disputes enable row level security;

-- What the customer already got back through their bank and we have not yet counted as a refund.
create function private.bank_returned(payment uuid) returns int
language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(d.cents) from private.bank_disputes d where d.payment_id = payment and d.state = 'lost'), 0)
    - coalesce((select sum(r.cents) from public.refunds r where r.payment_id = payment and r.state = 'by_bank'), 0))::int
$$;

-- Settles a refund for a customer whose bank already paid them: what we held covers our loss.
create function private.settled_by_bank(refund uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.refunds;
begin
  update public.refunds x set state = 'by_bank', refund_ref = null where x.id = refund returning * into r;
  perform private.post('refund_by_bank', 'by-bank:' || refund, r.payment_id, null, null, jsonb_build_object('held', r.cents, 'bank_disputes', -r.cents));
end $$;

-- Gives money back from a captured payment. If the worker already has their share, it is asked back first.
-- After a lost bank dispute the customer already has it, so this only decides that the worker does not.
create function private.give_back(payment uuid, back int, staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
  e public.earnings;
  was record;
  new_div record;
  less int;
  unsent int;
  still_there int;
  refund uuid;
  first_op uuid;
begin
  select * into p from public.payments where id = payment for update;
  if p.state <> 'captured' or p.bank_dispute = 'open' then perform private.fail('not_possible_now'); end if;
  if back is null or back < 1 or back > p.cents - p.refunded_cents - p.rewarded_cents or (p.bank_dispute = 'lost' and back > private.bank_returned(payment)) then
    perform private.fail('bad_amount');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('owes:' || p.worker_id, 0));
  select * into e from public.earnings x where x.payment_id = payment for update;
  if exists (select 1 from private.money_ops o where o.earning_id = e.id and o.state in ('waiting', 'stuck')) then perform private.fail('money_moving'); end if;
  was := private.division(p);
  update public.payments set refunded_cents = refunded_cents + back where id = payment returning * into p;
  new_div := private.division(p);
  insert into public.refunds (payment_id, customer_id, cents, by_staff) values (payment, p.customer_id, back, staff) returning id into refund;

  if exists (select 1 from private.ledger_txns t where t.source = 'release:' || payment) then
    less := was.net - new_div.net;
    if e.state = 'waiting' then
      -- Not sent yet: it comes out of what was waiting, then out of what had gone to an earlier debt.
      unsent := least(less, e.net_cents - e.offset_cents);
      perform private.post('refund_decided', 'decided:' || refund, payment, null, p.worker_id, jsonb_build_object('held', -back,
        'commission', was.commission - new_div.commission, 'customer_fees', was.fee - new_div.fee,
        'worker_payable', unsent, 'worker_owes', less - unsent));
      update public.earnings set gross_cents = new_div.gross, commission_cents = new_div.commission, net_cents = new_div.net,
        offset_cents = offset_cents - (less - unsent) where id = e.id;
    else
      perform private.post('refund_decided', 'decided:' || refund, payment, null, p.worker_id, jsonb_build_object('held', -back,
        'commission', was.commission - new_div.commission, 'customer_fees', was.fee - new_div.fee, 'worker_owes', less));
      still_there := least(less, e.sent_cents - e.reversed_cents);
      if still_there > 0 then
        insert into private.money_ops (kind, earning_id, cents, ref) values ('reverse', e.id, still_there, e.transfer_ref) returning id into first_op;
      end if;
      update public.earnings set refunded_cents = refunded_cents + less where id = e.id;
    end if;
  end if;
  if p.bank_dispute = 'lost' then
    perform private.settled_by_bank(refund);
  else
    insert into private.money_ops (kind, refund_id, cents, ref, after_op) values ('refund', refund, back, p.charge_ref, first_op);
  end if;
  perform private.payment_changed(p);
end $$;

-- What a change in the job does to its money ----------------------------------------------------

create function private.commission_for(worker uuid) returns int
language sql stable security definer set search_path = '' as $$
  select private.setting_int(case when private.is_pro(worker) then 'commission_pro_bps' else 'commission_bps' end)
$$;

create function private.check_stages(stages jsonb, price int, start timestamptz, minutes int) returns void
language plpgsql stable set search_path = '' as $$
declare
  s jsonb;
  total bigint := 0;
  last timestamptz;
begin
  if stages is null then
    -- A card is only held for a few days, so long work is paid in stages.
    if minutes > 1440 then perform private.fail('needs_stages'); end if;
    return;
  end if;
  if jsonb_typeof(stages) <> 'array' or jsonb_array_length(stages) not between 2 and 10 then perform private.fail('bad_stages'); end if;
  for s in select * from jsonb_array_elements(stages) loop
    if jsonb_typeof(s -> 'cents') is distinct from 'number' or (s ->> 'cents') !~ '^[0-9]{3,7}$' or (s ->> 'cents')::int < 500
      or length(trim(coalesce(s ->> 'title', ''))) not between 3 and 60 or coalesce(s ->> 'starts_at', '') !~ '^\d{4}-\d\d-\d\dT' then
      perform private.fail('bad_stages');
    end if;
    if (last is null and (s ->> 'starts_at')::timestamptz <> start) or (s ->> 'starts_at')::timestamptz <= last
      or (s ->> 'starts_at')::timestamptz >= start + make_interval(mins => minutes) then
      perform private.fail('bad_stages');
    end if;
    last := (s ->> 'starts_at')::timestamptz;
    total := total + (s ->> 'cents')::int;
  end loop;
  if total <> price then perform private.fail('bad_stages'); end if;
end $$;

create function private.plan_payment(j public.jobs, part_kind text, title text, work int, fee int, starts timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  part uuid;
  payment uuid;
begin
  insert into public.job_parts (job_id, kind, title, cents, starts_at) values (j.id, part_kind, plan_payment.title, work, starts) returning id into part;
  insert into public.payments (job_id, part_id, kind, customer_id, worker_id, cents, fee_cents, commission_bps, authorize_at)
  values (j.id, part, 'work', j.customer_id, j.worker_id, work + fee, fee, j.commission_bps,
    greatest(now(), starts - make_interval(hours => least(private.setting_int('authorize_ahead_hours'), 48))))
  returning id into payment;
  perform private.advance_payment(payment);
  return payment;
end $$;

create function private.plan_payments(job uuid, stages jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  s record;
begin
  select * into j from public.jobs where id = job;
  if stages is null then
    perform private.plan_payment(j, 'whole', j.title, j.price_cents, j.fee_cents, j.starts_at);
    return;
  end if;
  for s in select x.value as v, x.ordinality as n from jsonb_array_elements(stages) with ordinality x loop
    perform private.plan_payment(j, 'stage', trim(s.v ->> 'title'), (s.v ->> 'cents')::int,
      case when s.n = 1 then j.fee_cents else 0 end, (s.v ->> 'starts_at')::timestamptz);
  end loop;
end $$;

-- True once the first part of the job is covered. Work never starts without it.
create function private.payment_ready(job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.state in ('authorized', 'captured') from public.payments p join public.job_parts x on x.id = p.part_id
    where p.job_id = job and p.kind = 'work' and x.state <> 'cancelled' order by x.starts_at, x.created_at limit 1), false)
$$;
create function private.payment_failed(job uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.payments p where p.job_id = job and p.kind = 'work' and p.state = 'failed' and p.goal <> 'void')
$$;

create function private.set_goal(payment uuid, wanted text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.payments set goal = wanted where id = payment and state not in ('captured', 'cancelled');
  perform private.advance_payment(payment);
end $$;

create function private.check_submit(j public.jobs, worked numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.job_parts;
  less int;
begin
  if j.state <> 'in_progress' then return; end if;
  if exists (select 1 from public.payments p join private.money_ops o on o.payment_id = p.id
    where p.job_id = j.id and p.kind = 'work' and p.state = 'planned' and o.state = 'waiting') then
    perform private.fail('money_moving');
  end if;
  -- Handing it in again after a fix keeps the hours from the first time.
  if worked is null or worked = j.hours or exists (
    select 1 from public.job_parts q where q.job_id = j.id and q.kind = 'whole' and q.state = 'fixing') then return; end if;
  select * into x from public.job_parts q where q.job_id = j.id and q.kind = 'whole' and q.state = 'planned';
  if x.id is null or j.hours is null or worked < 0.5 or worked > j.hours or worked * 2 <> floor(worked * 2) then
    perform private.fail('bad_hours');
  end if;
  less := round(j.price_cents * worked / j.hours);
  update public.job_parts set cents = less where id = x.id;
  update public.payments p set cents = less + p.fee_cents where p.part_id = x.id and p.state <> 'captured';
end $$;

create function private.approve_part(part uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare payment uuid;
begin
  update public.job_parts set state = 'approved', approved_at = now() where id = part and state <> 'cancelled';
  for payment in select id from public.payments where part_id = part order by id loop
    perform private.set_goal(payment, 'capture');
    perform private.release(payment);
  end loop;
end $$;

-- Called by move_job() for every change of state.
create function private.money_follows(j public.jobs, act text, actor text, reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
  x public.job_parts;
  charge int := 0;
begin
  if act = 'submit' then
    for x in select * from public.job_parts q where q.job_id = j.id and q.state in ('planned', 'fixing') order by q.created_at loop
      -- An extra the card never covered is not payable. One it covered once is still owed if that hold has since gone.
      if x.kind = 'extra' and x.state = 'planned' and exists (
        select 1 from public.payments q where q.part_id = x.id and q.held_cents is null) then
        update public.job_parts set state = 'cancelled' where id = x.id;
        perform private.set_goal(q.id, 'void') from public.payments q where q.part_id = x.id;
      else
        update public.job_parts set state = 'submitted', submitted_at = now() where id = x.id;
        perform private.set_goal(q.id, 'capture') from public.payments q where q.part_id = x.id;
      end if;
    end loop;
    update public.change_orders c set state = 'lapsed' where c.job_id = j.id and c.state = 'asked';
  elsif act = 'request_fix' then
    update public.job_parts q set state = 'fixing' where q.job_id = j.id and q.state = 'submitted';
  elsif j.state = 'completed' then
    perform private.approve_part(q.id) from public.job_parts q where q.job_id = j.id and q.state not in ('approved', 'cancelled');
    perform private.advance_earning(e.id) from public.earnings e where e.job_id = j.id and e.state = 'waiting';
  elsif j.state in ('cancelled', 'open') then
    if act in ('cancel_booked', 'cancel_en_route') then
      if reason = 'no_show' and actor = 'worker' then
        charge := private.setting_int('no_show_fee_bps');
      elsif actor = 'customer' and reason is distinct from 'no_show'
        and (act = 'cancel_en_route' or j.starts_at <= now() + make_interval(hours => private.setting_int('late_cancel_hours')))
        -- A plan booked this visit by itself, so the customer gets a little time to say no.
        and not (j.plan_id is not null and act = 'cancel_booked' and j.booked_at > now() - make_interval(hours => private.setting_int('visit_skip_hours'))) then
        charge := private.setting_int('late_cancel_fee_bps');
      end if;
      charge := least(((j.price_cents::bigint * charge + 5000) / 10000)::int, private.setting_int('cancel_fee_max_cents'));
    end if;
    for p in select * from public.payments q where q.job_id = j.id and q.kind = 'work' and q.state not in ('captured', 'cancelled') and q.goal <> 'void'
      order by q.authorize_at, q.id for update loop
      if charge > 0 and p.state = 'authorized' then
        -- Takes the fee from what is already held and lets the rest go.
        update public.payments set kind = 'fee', cents = least(charge, p.cents), fee_cents = 0, commission_bps = 0 where id = p.id;
        charge := 0;
        perform private.set_goal(p.id, 'capture');
      else
        perform private.set_goal(p.id, 'void');
      end if;
    end loop;
    update public.job_parts q set state = 'cancelled' where q.job_id = j.id and q.state <> 'approved';
    update public.change_orders c set state = 'lapsed' where c.job_id = j.id and c.state = 'asked';
  elsif j.state = 'disputed' then
    -- Work never goes on after this, so stages nobody started are not paid for.
    for x in select q.* from public.job_parts q join public.payments f on f.part_id = q.id
      where q.job_id = j.id and q.kind = 'stage' and q.state = 'planned' and (
        exists (select 1 from public.job_parts w where w.job_id = j.id and w.kind = 'stage' and w.state = 'planned' and w.starts_at < q.starts_at)
        or (q.starts_at > now() and f.state in ('planned', 'failed'))) loop
      update public.job_parts set state = 'cancelled' where id = x.id;
      perform private.set_goal(q.id, 'void') from public.payments q where q.part_id = x.id;
    end loop;
    update public.change_orders c set state = 'lapsed' where c.job_id = j.id and c.state = 'asked';
  end if;
end $$;

-- Extras ---------------------------------------------------------------------------------------

create table public.change_orders (
  id uuid primary key,
  job_id uuid not null references public.jobs on delete restrict,
  worker_id uuid not null references auth.users on delete restrict,
  title text not null check (length(trim(title)) between 3 and 60),
  reason text not null default '' check (length(reason) <= 500),
  cents int not null check (cents between 500 and 5000000),
  state text not null default 'asked' check (state in ('asked', 'approved', 'declined', 'withdrawn', 'lapsed')),
  payment_id uuid references public.payments on delete restrict,
  asked_at timestamptz not null default now(),
  answered_at timestamptz
);
create unique index one_open_change on public.change_orders (job_id) where state = 'asked';
create index on public.change_orders (job_id, asked_at);
create index on public.change_orders (worker_id);
create index on public.change_orders (payment_id);
alter table public.change_orders enable row level security;
create policy "both sides read a job's extras" on public.change_orders for select to authenticated using (
  worker_id = (select auth.uid()) or exists (select 1 from public.jobs j where j.id = job_id and j.customer_id = (select auth.uid())));
grant select (id, job_id, worker_id, title, reason, cents, state, asked_at, answered_at) on public.change_orders to authenticated;

create function public.ask_for_more(new_id uuid, job uuid, title text, reason text, cents int) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs := private.my_job(job, 'worker');
begin
  if exists (select 1 from public.change_orders c where c.id = new_id) then
    if exists (select 1 from public.change_orders c where c.id = new_id and c.job_id = job and c.worker_id = j.worker_id
      and c.cents = ask_for_more.cents and c.title = trim(ask_for_more.title)) then return; end if;
    perform private.fail('already_sent');
  end if;
  if j.state not in ('en_route', 'in_progress') then perform private.fail('not_possible_now'); end if;
  if private.blocked(j.customer_id, j.worker_id) then perform private.fail('blocked'); end if;
  title := private.between_them(title);
  reason := private.between_them(reason);
  if private.words_tier(ask_for_more.title || ' . ' || coalesce(ask_for_more.reason, '')) > greatest(3, j.tier) then perform private.fail('not_allowed'); end if;
  if (select count(*) from public.change_orders c where c.job_id = job) >= 20 then perform private.fail('too_many'); end if;
  update public.change_orders c set state = 'withdrawn', answered_at = now() where c.job_id = job and c.state = 'asked';
  insert into public.change_orders (id, job_id, worker_id, title, reason, cents)
  values (new_id, job, j.worker_id, trim(ask_for_more.title), trim(coalesce(ask_for_more.reason, '')), ask_for_more.cents);
  perform private.ping(j.customer_id, 'extra', job);
  perform private.notify(j.customer_id, 'jobs', private.job_name(j), private.first_name(j.worker_id) || ' asks to add ' || private.dollars(ask_for_more.cents) || '. It needs your answer.',
    '/job/' || job, pressing => true);
end $$;

create function public.take_back_extra(extra uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.change_orders;
begin
  update public.change_orders x set state = 'withdrawn', answered_at = now()
  where x.id = extra and x.worker_id = auth.uid() and x.state = 'asked' returning * into c;
  if c.id is null then perform private.fail('not_possible_now'); end if;
  perform private.ping((select j.customer_id from public.jobs j where j.id = c.job_id), 'extra', c.job_id);
end $$;

-- seen_total is the amount the customer's screen showed.
create function public.answer_extra(extra uuid, approve boolean, seen_total int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.change_orders;
  j public.jobs;
  payment uuid;
begin
  select * into c from public.change_orders where id = extra;
  j := private.my_job(c.job_id, 'customer');
  select * into c from public.change_orders where id = extra for update;
  if approve and c.state = 'approved' then return; end if;
  if c.state <> 'asked' then perform private.fail('not_possible_now'); end if;
  if approve then
    if j.state not in ('en_route', 'in_progress') then perform private.fail('not_possible_now'); end if;
    if seen_total is distinct from c.cents then perform private.fail('price_changed'); end if;
    perform private.check_payer(j.customer_id, j.worker_id);
    payment := private.plan_payment(j, 'extra', c.title, c.cents, 0, now());
  end if;
  update public.change_orders set state = case when approve then 'approved' else 'declined' end, answered_at = now(), payment_id = payment where id = extra;
  perform private.ping(j.worker_id, 'extra', j.id);
  perform private.notify(j.worker_id, 'jobs', private.job_name(j), case when approve then 'They said yes to ' || private.dollars(c.cents) || ' more.' else 'They said no to the extra.' end,
    '/job/' || j.id, pressing => true);
end $$;

-- Stages ---------------------------------------------------------------------------------------

-- Every stage but the last. The last is handed in with the job.
create function public.submit_stage(part uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.job_parts;
  j public.jobs;
begin
  select * into x from public.job_parts where id = part;
  j := private.my_job(x.job_id, 'worker');
  select * into x from public.job_parts where id = part for update;
  if x.state = 'submitted' then return; end if;
  if j.state <> 'in_progress' or x.kind <> 'stage' or x.state <> 'planned'
    or not exists (select 1 from public.job_parts q where q.job_id = j.id and q.kind = 'stage' and q.state = 'planned' and q.starts_at > x.starts_at) then
    perform private.fail('not_possible_now');
  end if;
  if exists (select 1 from public.payments p join private.money_ops o on o.payment_id = p.id where p.part_id = part and p.state = 'planned' and o.state = 'waiting') then
    perform private.fail('money_moving');
  end if;
  -- Finished ahead of its hold is fine: it is held and charged now.
  if not exists (select 1 from public.payments p where p.part_id = part and p.state in ('planned', 'authorized')) then perform private.fail('payment_not_ready'); end if;
  update public.job_parts set state = 'submitted', submitted_at = now() where id = part;
  perform private.set_goal(p.id, 'capture') from public.payments p where p.part_id = part;
  perform private.ping(j.customer_id, 'job', j.id);
  perform private.notify(j.customer_id, 'jobs', private.job_name(j), 'A stage is done. Look it over.', '/job/' || j.id, email => true);
end $$;

create function public.approve_stage(part uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  x public.job_parts;
  j public.jobs;
begin
  select * into x from public.job_parts where id = part;
  j := private.my_job(x.job_id, 'customer');
  select * into x from public.job_parts where id = part for update;
  if x.state = 'approved' then return; end if;
  if x.kind <> 'stage' or x.state <> 'submitted' or j.state <> 'in_progress' then perform private.fail('not_possible_now'); end if;
  perform private.approve_part(part);
  perform private.ping(j.worker_id, 'job', j.id);
end $$;

-- What members do ------------------------------------------------------------------------------

-- Everything the job screen needs to say about money. Each side sees only its own figures.
create function public.job_money(job uuid) returns table (part_id uuid, kind text, title text, cents int, starts_at timestamptz, part_state text,
  payment_id uuid, pays text, problem text, refunded_cents int, unsent_cents int, worker_cents int, worker_state text, commission_bps int)
language sql stable security definer set search_path = '' as $$
  select x.id, coalesce(x.kind, p.kind), coalesce(x.title, ''), p.cents, x.starts_at, x.state,
    case when me.hires then p.id end,
    case p.state when 'planned' then case
        when exists (select 1 from private.money_ops o where o.payment_id = p.id and o.state = 'stuck') then 'stuck'
        when private.payment_busy(p.id) or p.authorize_at <= now() then 'checking' else 'later' end
      when 'authorized' then 'ready' when 'failed' then 'problem' when 'captured' then 'paid' else 'cancelled' end,
    case when me.hires then p.problem end,
    -- What went back to the customer, and what should have but did not arrive.
    p.refunded_cents - f.cents, f.cents,
    case when not me.hires then (private.division(p)).net end,
    case when not me.hires then case when e.id is null then 'none' when e.state = 'sent' then 'sent'
      when j.state = 'disputed' or p.bank_dispute = 'open' then 'on_hold' when e.available_at > now() then 'new_worker'
      when not coalesce(a.ready, false) then 'needs_account' when a.hold_until > now() then 'account_changed' else 'sending' end end,
    case when not me.hires then p.commission_bps end
  from public.jobs j
  cross join lateral (select j.customer_id = auth.uid() as hires) me
  join public.payments p on p.job_id = j.id and p.worker_id = coalesce(j.worker_id, p.worker_id)
  left join public.job_parts x on x.id = p.part_id
  left join public.earnings e on e.payment_id = p.id
  left join private.payout_accounts a on a.user_id = p.worker_id
  cross join lateral (select coalesce(sum(r.cents), 0)::int as cents from public.refunds r where r.payment_id = p.id and r.state = 'failed') f
  where j.id = job and (me.hires or (j.worker_id = auth.uid() and p.worker_id = auth.uid() and (p.kind = 'work' or p.state = 'captured')))
    and p.goal <> 'void'
  order by x.starts_at nulls last, p.created_at
$$;

create function public.tip_job(new_id uuid, job uuid, cents int) returns void
language plpgsql security definer set search_path = '' as $$
declare j public.jobs := private.my_job(job, 'customer');
begin
  if exists (select 1 from public.payments p where p.id = new_id) then
    if exists (select 1 from public.payments p where p.id = new_id and p.customer_id = j.customer_id and p.job_id = job and p.cents = tip_job.cents and p.kind = 'tip')
      then return; end if;
    perform private.fail('already_sent');
  end if;
  if j.state <> 'completed' or j.completed_at < now() - make_interval(days => private.setting_int('tip_days')) then perform private.fail('not_possible_now'); end if;
  if tip_job.cents is null or tip_job.cents < 100 or tip_job.cents > private.setting_int('tip_max_cents') then perform private.fail('bad_amount'); end if;
  if (select count(*) from public.payments p where p.job_id = job and p.kind = 'tip' and p.state <> 'cancelled') >= 3 then perform private.fail('too_many'); end if;
  perform private.check_payer(j.customer_id, j.worker_id);
  insert into public.payments (id, job_id, kind, customer_id, worker_id, cents, commission_bps, goal, authorize_at)
  values (new_id, job, 'tip', j.customer_id, j.worker_id, tip_job.cents, 0, 'capture', now());
  perform private.advance_payment(new_id);
end $$;

-- Tries a failed payment again with the chosen card.
create function public.retry_payment(payment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  select * into p from public.payments x where x.id = payment and x.customer_id = auth.uid() for update;
  if p.id is null then raise exception 'not_your_job' using errcode = '42501'; end if;
  if p.state <> 'failed' or p.goal = 'void' then return; end if;
  if not private.can_pay(p.customer_id) then perform private.fail('card_required'); end if;
  if not private.within_limit('retry:' || p.customer_id, 10, '1 hour') then perform private.fail('too_many'); end if;
  perform private.start_over(payment);
end $$;

create function private.start_over(payment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  select * into p from public.payments where id = payment for update;
  if p.intent_ref is not null then insert into private.money_ops (kind, ref) values ('void', p.intent_ref); end if;
  update public.payments set state = 'planned', problem = null, intent_ref = null where id = payment;
  perform private.advance_payment(payment);
end $$;

-- Gives up on a tip that did not go through.
create function public.drop_tip(payment uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.payments p where p.id = payment and p.customer_id = auth.uid() and p.kind = 'tip' and p.state = 'failed') then
    perform private.fail('not_possible_now');
  end if;
  perform private.set_goal(payment, 'void');
end $$;

create function public.choose_card(card uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if not exists (select 1 from public.cards c where c.id = card and c.user_id = me and c.removed_at is null) then perform private.fail('not_possible_now'); end if;
  update public.cards c set chosen = false where c.user_id = me and c.chosen and c.id <> card;
  update public.cards c set chosen = true where c.id = card;
  perform private.start_over(p.id) from public.payments p where p.customer_id = me and p.state = 'failed' and p.goal <> 'void';
end $$;

create function public.remove_card(card uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  c public.cards;
  next_card uuid;
begin
  select * into c from public.cards x where x.id = card and x.user_id = me and x.removed_at is null for no key update;
  if c.id is null then return; end if;
  select x.id into next_card from public.cards x where x.user_id = me and x.id <> card and x.removed_at is null order by x.added_at desc limit 1;
  if next_card is null and exists (select 1 from public.jobs j where j.customer_id = me
    and (j.state in ('booked', 'en_route', 'in_progress', 'submitted', 'disputed') or (j.state = 'open' and j.first_come))) then
    perform private.fail('card_in_use');
  end if;
  update public.cards x set removed_at = now(), chosen = false where x.id = card;
  if c.chosen and next_card is not null then perform public.choose_card(next_card); end if;
  insert into private.money_ops (kind, card_id, ref) values ('forget_card', card, c.method_ref);
end $$;

-- The "wallet" function calls these as the member before it talks to the provider.
create function public.may_add_card() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(settling => true);
begin
  if not private.within_limit('card:' || me, private.setting_int('cards_per_day') * 3, '1 day')
    or (select count(*) from public.cards c where c.user_id = me and c.added_at > now() - interval '1 day') >= private.setting_int('cards_per_day') then
    perform private.fail('too_many');
  end if;
end $$;

-- Every question that makes us ask a provider something.
create function public.may_check() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign_in_required' using errcode = '42501'; end if;
  if not private.within_limit('provider:' || auth.uid(), 60, '1 hour') then perform private.fail('too_many'); end if;
end $$;

create function public.may_set_up_payouts() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_member(settling => true);
begin
  if not private.signed_in_recently() then raise exception 'sign_in_again' using errcode = '42501'; end if;
  if not exists (select 1 from public.worker_profiles w where w.user_id = me) then perform private.fail('not_a_worker'); end if;
  if not private.proved_lately(me) and not exists (select 1 from private.concerns c where c.kind = 'unproven_payout' and c.member_id = me
    and c.closed_at is null) then
    insert into private.concerns (kind, member_id, detail) values ('unproven_payout', me, 'Opened payout details from an app we could not confirm is ours');
  end if;
end $$;

create function public.payout_status() returns table (started boolean, ready boolean, needs_more boolean, bank_last4 text, hold_until timestamptz,
  waiting_cents bigint, owed_cents bigint)
language sql stable security definer set search_path = '' as $$
  select a.user_id is not null, coalesce(a.ready, false), coalesce(a.needs_more, false), a.bank_last4, case when a.hold_until > now() then a.hold_until end,
    (select coalesce(sum(e.net_cents - e.offset_cents), 0) from public.earnings e where e.worker_id = me.id and e.state = 'waiting'),
    private.still_owed(me.id)
  from (select auth.uid() as id) me left join private.payout_accounts a on a.user_id = me.id
  where me.id is not null
$$;

-- What the server does -------------------------------------------------------------------------

create function private.check_caller(sender_key text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from vault.decrypted_secrets v where v.name = 'sender_key' and v.decrypted_secret = check_caller.sender_key) then
    raise exception 'wrong_sender_key' using errcode = '42501';
  end if;
end $$;

-- Takes the next few things to ask the provider for.
create function public.claim_money(sender_key text) returns setof jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_caller(sender_key);
  return query
  with taken as (
    update private.money_ops o set tries = o.tries + 1, next_try_at = now() + interval '30 seconds' * (o.tries + 1) ^ 2
    where o.id in (
      select w.id from private.money_ops w where w.state = 'waiting' and w.next_try_at <= now()
        and not exists (select 1 from private.money_ops f where f.id = w.after_op and f.state = 'waiting')
        -- A card is not forgotten while something still means to use it.
        and not (w.kind = 'forget_card' and exists (
          select 1 from private.money_ops f where f.card_id = w.card_id and f.kind = 'authorize' and f.state = 'waiting'))
      order by w.created_at limit 10 for update skip locked)
    returning o.*)
  select jsonb_build_object('id', o.id, 'kind', o.kind, 'again', o.tries > 1, 'cents', o.cents, 'ref', o.ref,
    'payment', o.payment_id, 'group', coalesce(o.payment_id, e.payment_id, r.payment_id),
    'customer', b.customer_ref, 'method', c.method_ref,
    'account', case when o.kind in ('pause_payouts', 'resume_payouts') then o.ref else a.account_ref end)
  from taken o
  left join public.cards c on c.id = o.card_id
  left join public.payments p on p.id = o.payment_id
  left join private.payers b on b.user_id = coalesce(p.customer_id, c.user_id)
  left join public.earnings e on e.id = o.earning_id
  left join private.payout_accounts a on a.user_id = e.worker_id
  left join public.refunds r on r.id = o.refund_id;
end $$;

-- outcome is one of {"done": {...}}, {"refused": "why", ...}, or {"again": "problem"} when nobody knows whether it worked.
create function public.finish_money(op uuid, outcome jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o private.money_ops;
  p public.payments;
  e public.earnings;
  got jsonb := outcome -> 'done';
  why text := outcome ->> 'refused';
begin
  -- The payment first, as everywhere else, so two callers cannot wait on each other.
  select * into o from private.money_ops where id = op;
  if o.payment_id is not null then perform 1 from public.payments where id = o.payment_id for update; end if;
  select * into o from private.money_ops where id = op for update;
  if o.id is null or o.state not in ('waiting', 'stuck') then return; end if;
  if got is null and why is null then
    update private.money_ops set problem = left(outcome ->> 'again', 200), state = case when tries >= 10 then 'stuck' else 'waiting' end where id = op;
    if o.tries >= 10 then
      insert into private.concerns (kind, detail) values ('money_stuck', o.kind || ' ' || op || ': ' || left(coalesce(outcome ->> 'again', ''), 200));
    end if;
    return;
  end if;
  update private.money_ops set state = case when got is null then 'refused' else 'done' end, problem = why, finished_at = now() where id = op;

  if o.kind in ('authorize', 'capture', 'void') and o.payment_id is not null then
    select * into p from public.payments where id = o.payment_id;
    if o.kind = 'authorize' and got is not null then
      perform private.payment_held(p, got ->> 'intent', (got ->> 'capture_before')::timestamptz, o.cents, o.card_id);
    elsif o.kind = 'authorize' then
      if p.state = 'authorized' then
        -- A renewal that failed. The old hold still stands until it runs out.
        update public.payments set tried_at = now() where id = p.id;
        if outcome ->> 'intent' is not null then insert into private.money_ops (kind, ref) values ('void', outcome ->> 'intent'); end if;
      else
        update public.payments set card_id = o.card_id where id = p.id;
        perform private.payment_refused(p, why, outcome ->> 'intent');
      end if;
    elsif o.kind = 'capture' and got is not null then
      perform private.payment_captured(p, got ->> 'charge', coalesce((got ->> 'cost')::int, 0), got ->> 'entry');
    elsif o.kind = 'capture' then
      -- The hold ran out before it was used. It is set up again and captured straight away.
      update public.payments set state = 'planned', intent_ref = null, capture_before = null where id = p.id;
    else
      update public.payments set state = 'cancelled', problem = null where id = p.id;
      perform private.payment_changed(p);
    end if;
    perform private.advance_payment(p.id);
  elsif o.kind = 'transfer' then
    select * into e from public.earnings where id = o.earning_id for update;
    if got is not null then
      update public.earnings set state = 'sent', sent_cents = o.cents, sent_at = now(), transfer_ref = got ->> 'transfer' where id = e.id;
      perform private.post('transfer', 'transfer:' || o.id, e.payment_id, got ->> 'entry', e.worker_id,
        jsonb_build_object('worker_payable', o.cents, 'processor', -o.cents));
    else
      -- Their account cannot take money. It is checked again before the next try.
      update private.payout_accounts set ready = false, needs_more = true where user_id = e.worker_id;
      insert into private.concerns (kind, member_id, job_id, detail) values ('transfer_refused', e.worker_id, e.job_id, left(why, 200));
    end if;
    perform private.ping(e.worker_id, 'money', e.job_id);
  elsif o.kind = 'reverse' then
    select * into e from public.earnings where id = o.earning_id for update;
    if got is not null then
      update public.earnings set reversed_cents = reversed_cents + o.cents where id = e.id;
      perform private.post('reversal', 'reversal:' || o.id, e.payment_id, got ->> 'entry', e.worker_id,
        jsonb_build_object('processor', o.cents, 'worker_owes', -o.cents));
    else
      -- They no longer have it there. We pay the customer, and the worker owes it.
      insert into private.concerns (kind, member_id, job_id, detail) values ('worker_owes', e.worker_id, e.job_id, o.cents || ' cents could not be taken back');
    end if;
    perform private.ping(e.worker_id, 'money', e.job_id);
  elsif o.kind = 'refund' then
    select x.* into p from public.payments x join public.refunds r on r.payment_id = x.id where r.id = o.refund_id;
    if got is not null then
      update public.refunds set state = 'sent', refund_ref = got ->> 'refund' where id = o.refund_id;
      perform private.post('refund', 'refund:' || o.id, p.id, got ->> 'entry', null, jsonb_build_object('held', o.cents, 'processor', -o.cents));
    else
      update public.refunds set state = 'failed' where id = o.refund_id;
      insert into private.concerns (kind, member_id, job_id, detail) values ('refund_failed', p.customer_id, p.job_id, left(why, 200));
    end if;
    perform private.payment_changed(p);
  end if;
end $$;

-- What the provider says about a hold right now. Used after a customer confirms with their bank, and by webhooks.
create function public.note_intent(intent text, facts jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.payments;
begin
  select * into p from public.payments where intent_ref = intent for update;
  if p.id is null or private.payment_busy(p.id) then return; end if;
  case facts ->> 'state'
    when 'authorized' then
      if p.state = 'failed' then
        perform private.payment_held(p, intent, (facts ->> 'capture_before')::timestamptz, (facts ->> 'cents')::int, null);
        perform private.advance_payment(p.id);
      end if;
    when 'captured' then
      if p.state in ('authorized', 'failed') and p.goal = 'capture' then
        perform private.payment_captured(p, facts ->> 'charge', coalesce((facts ->> 'cost')::int, 0), facts ->> 'entry');
      end if;
    when 'cancelled' then
      -- The bank or the provider let it go. If the job still needs it, it is set up again.
      if p.state = 'authorized' then
        update public.payments set state = 'planned', intent_ref = null, capture_before = null where id = p.id;
        perform private.advance_payment(p.id);
      end if;
    else null;
  end case;
end $$;

create function public.find_payer(member uuid) returns text
language sql stable security definer set search_path = '' as $$ select customer_ref from private.payers where user_id = member $$;
create function public.save_payer(member uuid, customer text) returns text
language sql security definer set search_path = '' as $$
  insert into private.payers values (member, customer) on conflict (user_id) do update set user_id = excluded.user_id returning customer_ref
$$;

-- A payment that waits for its customer to confirm it with their bank.
create function public.find_intent(member uuid, payment uuid) returns text
language sql stable security definer set search_path = '' as $$
  select intent_ref from public.payments where id = payment and customer_id = member and state = 'failed' and goal <> 'void' and problem = 'authenticate'
$$;

create function public.save_card(member uuid, card jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare saved uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('cards:' || member, 0));
  select c.id into saved from public.cards c where c.method_ref = card ->> 'method' and c.user_id = member;
  if saved is null then
    perform private.seen_before(member, 'card', card ->> 'fingerprint');
    -- The same card added again replaces the old copy.
    insert into private.money_ops (kind, card_id, ref)
    select 'forget_card', c.id, c.method_ref from public.cards c where c.user_id = member and c.fingerprint = card ->> 'fingerprint' and c.removed_at is null;
    update public.cards c set removed_at = now(), chosen = false where c.user_id = member and c.fingerprint = card ->> 'fingerprint' and c.removed_at is null;
    update public.cards c set chosen = false where c.user_id = member and c.chosen;
    insert into public.cards (user_id, method_ref, fingerprint, brand, last4, exp_month, exp_year, wallet, chosen)
    values (member, card ->> 'method', card ->> 'fingerprint', card ->> 'brand', card ->> 'last4', (card ->> 'exp_month')::int,
      (card ->> 'exp_year')::int, card ->> 'wallet', true) returning id into saved;
    perform private.start_over(p.id) from public.payments p where p.customer_id = member and p.state = 'failed' and p.goal <> 'void';
  end if;
  return saved;
end $$;

create function public.find_payout_account(member uuid) returns text
language sql stable security definer set search_path = '' as $$ select account_ref from private.payout_accounts where user_id = member $$;

create function public.refresh_payout_account(account jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  was private.payout_accounts;
  moved boolean;
begin
  select * into was from private.payout_accounts a where a.account_ref = account ->> 'ref' for update;
  -- A late message must not write anything back for someone who left.
  if was.user_id is null or exists (select 1 from public.accounts a where a.user_id = was.user_id and a.status = 'erased') then return; end if;
  moved := was.bank_key is not null and account ->> 'bank_key' is distinct from was.bank_key;
  update private.payout_accounts a set ready = (account ->> 'ready')::boolean, needs_more = (account ->> 'needs_more')::boolean,
    bank_last4 = account ->> 'bank_last4', bank_key = coalesce(account ->> 'bank_key', a.bank_key), checked_at = now(),
    -- Twice as long when the change did not come from a phone we could confirm.
    hold_until = case when moved then now() + make_interval(hours => private.setting_int('payout_change_hold_hours')
      * case when private.proved_lately(was.user_id) then 1 else 2 end) else a.hold_until end,
    paused = a.paused or moved
  where a.user_id = was.user_id;
  if account ->> 'bank_key' is distinct from was.bank_key and exists (select 1 from private.payout_accounts o
    where o.bank_key = account ->> 'bank_key' and o.user_id <> was.user_id) then
    -- A couple may share a bank account. So may one person with two accounts.
    insert into private.concerns (kind, member_id, detail)
    select 'same_bank', was.user_id, 'Same bank account as member ' || o.user_id from private.payout_accounts o
    where o.bank_key = account ->> 'bank_key' and o.user_id <> was.user_id limit 1;
  end if;
  if moved then
    insert into private.money_ops (kind, ref) values ('pause_payouts', was.account_ref);
    perform private.mail(was.user_id, 'Your payout account changed',
      'The bank account or card where I''ll Do It pays you was just changed. Payouts are paused for a short time as a precaution.' || E'\n\n'
      || 'If this was not you, open the app, go to You, choose "Sign out everywhere", and contact support.');
  end if;
  perform private.advance_earning(e.id) from public.earnings e where e.worker_id = was.user_id and e.state = 'waiting' order by e.earned_at;
  perform private.ping(was.user_id, 'money', null);
end $$;

-- account: {"ref", "ready", "needs_more", "bank_last4", "bank_key"} as the provider has it now.
create function public.save_payout_account(member uuid, account jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into private.payout_accounts (user_id, account_ref) values (member, account ->> 'ref') on conflict (user_id) do nothing;
  select public.refresh_payout_account(account);
$$;

create function public.note_payout(account text, payout text, amount int, now_is text, arrives date) returns void
language plpgsql security definer set search_path = '' as $$
declare who uuid := (select a.user_id from private.payout_accounts a where a.account_ref = account);
begin
  if who is null then return; end if;
  insert into public.payouts as x (worker_id, cents, state, arrives_on, payout_ref) values (who, amount, now_is, arrives, payout)
  on conflict (payout_ref) do update set state = excluded.state, arrives_on = excluded.arrives_on;
  perform private.ping(who, 'money', null);
end $$;

-- Webhooks. Returns false when this event was already handled.
create table private.provider_events (
  id text primary key,
  kind text not null,
  at timestamptz not null default now()
);
create index on private.provider_events (at);
alter table private.provider_events enable row level security;
create function public.event_seen(event text) returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from private.provider_events where id = event) $$;
-- Recorded after the work, so one that failed half way is done again. Everything it does is safe to repeat.
create function public.event_done(event text, kind text) returns void
language sql security definer set search_path = '' as $$
  insert into private.provider_events (id, kind) values (event, event_done.kind) on conflict do nothing
$$;

-- taken and returned are the provider's lines for the money leaving and coming back.
create function public.note_bank_dispute(dispute text, charge text, amount int, cost int, now_is text, taken text, returned text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
  was text;
begin
  select * into p from public.payments where charge_ref = charge for update;
  if p.id is null then
    -- It can arrive before we have recorded the payment. Failing makes the provider send it again, and the daily check finds what never fits.
    raise exception 'unknown_charge' using errcode = 'P0002';
  end if;
  select d.state into was from private.bank_disputes d where d.dispute_ref = dispute;
  if was is not distinct from now_is or was in ('won', 'lost') then return; end if;
  if was is null then
    insert into private.bank_disputes values (dispute, p.id, amount, now_is);
    perform private.post('bank_dispute', 'dispute:' || dispute, p.id, taken, null, jsonb_build_object(
      'bank_disputes', amount, 'processing_costs', cost, 'processor', -amount - cost));
    insert into private.concerns (kind, member_id, job_id, detail) values ('bank_dispute', p.customer_id, p.job_id, amount || ' cents');
  else
    update private.bank_disputes d set state = now_is where d.dispute_ref = dispute;
  end if;
  update public.payments set bank_dispute = now_is where id = p.id;
  if now_is = 'won' then
    perform private.post('bank_dispute_won', 'dispute-won:' || dispute, p.id, returned, null, jsonb_build_object('processor', amount, 'bank_disputes', -amount));
  end if;
  -- Won or lost, the worker did the work. The loss stays with us unless staff take it back.
  if now_is <> 'open' then
    perform private.release(p.id);
    perform private.advance_earning(e.id) from public.earnings e where e.payment_id = p.id;
  end if;
end $$;

-- A refund the customer's bank sent back, days after it was made. We still owe it.
create function public.note_refund_failed(refund text, entry text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.refunds;
  p public.payments;
begin
  update public.refunds x set state = 'failed' where x.refund_ref = refund and x.state = 'sent' returning * into r;
  if r.id is null then return; end if;
  select * into p from public.payments where id = r.payment_id;
  perform private.post('refund_returned', 'refund-returned:' || refund, p.id, entry, null, jsonb_build_object('processor', r.cents, 'held', -r.cents));
  insert into private.concerns (kind, member_id, job_id, detail) values ('refund_failed', p.customer_id, p.job_id, r.cents || ' cents came back');
  perform private.payment_changed(p);
end $$;

-- Staff ----------------------------------------------------------------------------------------

-- Ends a dispute. back is what the customer gets; the worker is paid for the rest.
create function private.settle_dispute(me uuid, job uuid, back int, note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  p public.payments;
  total int;
  still int := back;
  taken int;
begin
  select * into j from public.jobs x where x.id = job for update;
  if j.state <> 'disputed' then perform private.fail('not_possible_now'); end if;
  if length(trim(coalesce(note, ''))) < 10 then perform private.fail('note_required'); end if;
  perform 1 from public.payments q where q.job_id = job and q.kind = 'work' order by q.id for update;
  if exists (select 1 from public.payments q left join public.earnings e on e.payment_id = q.id where q.job_id = job and q.kind = 'work'
    and (private.payment_busy(q.id) or exists (select 1 from private.money_ops o where o.earning_id = e.id and o.state in ('waiting', 'stuck')))) then
    perform private.fail('money_moving');
  end if;
  select coalesce(sum(q.cents - q.refunded_cents - q.rewarded_cents), 0) into total from public.payments q
  where q.job_id = job and q.kind = 'work' and q.state <> 'cancelled' and q.goal <> 'void' and coalesce(q.bank_dispute, 'won') = 'won';
  if back is null or back < 0 or back > total then perform private.fail('bad_amount'); end if;
  -- The latest work first.
  for p in select * from public.payments q where q.job_id = job and q.kind = 'work' and q.state <> 'cancelled' and q.goal <> 'void'
    and coalesce(q.bank_dispute, 'won') = 'won' order by (select x.starts_at from public.job_parts x where x.id = q.part_id) desc, q.created_at desc, q.id loop
    taken := least(still, p.cents - p.refunded_cents - p.rewarded_cents);
    continue when taken = 0;
    still := still - taken;
    if p.state = 'captured' then
      perform private.give_back(p.id, taken, me);
    elsif taken = p.cents then
      perform private.set_goal(p.id, 'void');
      update public.job_parts x set state = 'cancelled' where x.id = p.part_id;
    else
      -- Never charged, so the customer is simply charged less.
      update public.payments q set cents = q.cents - taken, fee_cents = least(q.fee_cents, q.cents - taken) where q.id = p.id;
    end if;
  end loop;
  perform private.move_job(job, case when back = total and back > 0 then 'resolve_cancel' else 'resolve_complete' end, 'admin', me, note => note);
  insert into private.audit_log (actor, action, target, after)
  values (me, 'decide_dispute', 'jobs:' || job, jsonb_build_object('back', back, 'of', total, 'note', note));
end $$;

create function private.refund_by_staff(me uuid, payment uuid, back int, note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if length(trim(coalesce(note, ''))) < 10 then perform private.fail('note_required'); end if;
  perform private.give_back(payment, back, me);
  insert into private.audit_log (actor, action, target, after)
  values (me, 'refund_payment', 'payments:' || payment, jsonb_build_object('back', back, 'note', note));
end $$;

-- Large amounts wait for a second person.
create table private.approvals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('dispute', 'refund')),
  target uuid not null,
  cents int not null,
  note text not null,
  asked_by uuid not null,
  asked_at timestamptz not null default now(),
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'refused')),
  decided_by uuid,
  decided_at timestamptz,
  check (decided_by <> asked_by)
);
create unique index one_waiting on private.approvals (target) where state = 'waiting';
alter table private.approvals enable row level security;

create function private.ask_approval(me uuid, of_kind text, of_target uuid, amount int, why text, most bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  before bigint;
begin
  select * into j from public.jobs x where x.id = coalesce((select q.job_id from public.payments q where q.id = of_target), of_target);
  perform private.not_about_me(me, j.customer_id, j.worker_id);
  if amount > most then perform private.fail('bad_amount'); end if;
  -- Two at the same moment would each see nothing given back yet.
  perform pg_advisory_xact_lock(hashtextextended('refunds:' || j.customer_id, 0));
  -- What this customer already got back counts too, so a large refund cannot be sent in small pieces.
  select coalesce(sum(r.cents), 0) into before from public.refunds r join public.payments q on q.id = r.payment_id
  where r.state <> 'failed' and not r.reward and (q.job_id = j.id or (r.customer_id = j.customer_id and r.at > now() - interval '30 days'));
  if amount is null or amount + before < private.setting_int('second_approver_cents') then return false; end if;
  if length(trim(coalesce(why, ''))) < 10 then perform private.fail('note_required'); end if;
  if exists (select 1 from private.approvals a where a.target = of_target and a.state = 'waiting') then perform private.fail('already_waiting'); end if;
  insert into private.approvals (kind, target, cents, note, asked_by) values (of_kind, of_target, amount, why, me);
  insert into private.audit_log (actor, action, target, after) values (me, 'ask_approval', of_kind || ':' || of_target,
    jsonb_build_object('cents', amount, 'note', why));
  return true;
end $$;

-- These return 'done', or 'waiting' when a second person has to agree.
create function public.decide_dispute(job uuid, back int, note text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff('support');
begin
  if private.ask_approval(me, 'dispute', job, back, note, (select coalesce(sum(q.cents - q.refunded_cents - q.rewarded_cents), 0) from public.payments q
    where q.job_id = job and q.kind = 'work' and q.state <> 'cancelled' and q.goal <> 'void')) then return 'waiting'; end if;
  perform private.settle_dispute(me, job, back, note);
  return 'done';
end $$;
create function public.refund_payment(payment uuid, back int, note text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff('finance');
begin
  if private.ask_approval(me, 'refund', payment, back, note, (select q.cents - q.refunded_cents - q.rewarded_cents from public.payments q where q.id = payment)) then return 'waiting'; end if;
  perform private.refund_by_staff(me, payment, back, note);
  return 'done';
end $$;
create function public.decide_approval(approval uuid, approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('finance');
  a private.approvals;
begin
  select * into a from private.approvals x where x.id = approval for update;
  if a.id is null or a.state <> 'waiting' then perform private.fail('not_possible_now'); end if;
  perform private.not_about_me(me, j.customer_id, j.worker_id) from public.jobs j
  where j.id = coalesce((select q.job_id from public.payments q where q.id = a.target), a.target);
  -- Turning down your own is fine.
  if a.asked_by = me then
    if approve then perform private.fail('second_person_needed'); end if;
    delete from private.approvals x where x.id = approval;
  else
    update private.approvals x set state = case when approve then 'approved' else 'refused' end, decided_by = me, decided_at = now() where x.id = approval;
    if approve and a.kind = 'dispute' then perform private.settle_dispute(me, a.target, a.cents, a.note);
    elsif approve then perform private.refund_by_staff(me, a.target, a.cents, a.note); end if;
  end if;
  insert into private.audit_log (actor, action, target, after) values (me, 'decide_approval', a.kind || ':' || a.target,
    jsonb_build_object('approve', approve, 'cents', a.cents, 'asked_by', a.asked_by));
end $$;

-- Sends a refund that failed once more, or settles it when the customer's bank has paid them since.
create function public.retry_refund(refund uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_staff('finance');
  r public.refunds;
  p public.payments;
begin
  select * into r from public.refunds where id = refund;
  select * into p from public.payments where id = r.payment_id for update;
  select * into r from public.refunds where id = refund for update;
  perform private.not_about_me(me, p.customer_id, p.worker_id);
  if r.id is null or r.state <> 'failed' or p.bank_dispute = 'open' then perform private.fail('not_possible_now'); end if;
  if p.bank_dispute = 'lost' and private.bank_returned(p.id) >= r.cents then
    perform private.settled_by_bank(refund);
  else
    update public.refunds set state = 'sending', refund_ref = null where id = refund;
    insert into private.money_ops (kind, refund_id, cents, ref) values ('refund', refund, r.cents, p.charge_ref);
  end if;
  insert into private.audit_log (actor, action, target) values (me, 'retry_refund', 'refunds:' || refund);
  perform private.payment_changed(p);
end $$;

-- Puts something the provider never answered back in line.
create function public.retry_money(op uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_staff('finance');
begin
  update private.money_ops o set state = 'waiting', tries = 1, next_try_at = now() where o.id = op and o.state = 'stuck';
  if not found then perform private.fail('not_possible_now'); end if;
  insert into private.audit_log (actor, action, target) values (me, 'retry_money', 'money_ops:' || op);
  perform private.wake('pay');
end $$;

-- Every day the provider's records are checked against ours -------------------------------------

create table private.reconciliations (
  day date primary key,
  at timestamptz not null default now(),
  matched int not null,
  problems jsonb not null
);
alter table private.reconciliations enable row level security;

-- rows: [{"ref", "kind", "cents", "at"}] from the provider, cents after its own fee.
create function public.reconcile(sender_key text, for_day date, rows jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  opens timestamptz := for_day::timestamp at time zone 'UTC';
  r record;
  ours bigint;
  good int := 0;
  bad jsonb := '[]';
begin
  perform private.check_caller(sender_key);
  for r in select x ->> 'ref' as ref, min(x ->> 'kind') as kind, sum((x ->> 'cents')::bigint)::bigint as cents, min(x ->> 'at')::timestamptz as at
    from jsonb_array_elements(rows) x group by 1 loop
    continue when r.at < opens or r.at >= opens + interval '1 day';
    -- Things the provider does by itself: paying out to our bank, and its own charges.
    if r.kind in ('payout', 'provider_charge') then
      perform private.post(r.kind, r.kind || ':' || r.ref, null, r.ref, null, jsonb_build_object('processor', r.cents,
        case r.kind when 'payout' then 'bank' else 'processing_costs' end, -r.cents));
    end if;
    select sum(e.cents) into ours from private.ledger_txns t join private.ledger_entries e on e.txn_id = t.id
    where t.provider_ref = r.ref and e.account = 'processor';
    if ours is not distinct from r.cents then good := good + 1;
    else bad := bad || jsonb_build_object('ref', r.ref, 'provider', r.cents, 'ledger', ours); end if;
  end loop;
  for r in select t.provider_ref as ref, sum(e.cents)::bigint as cents from private.ledger_txns t join private.ledger_entries e on e.txn_id = t.id
    where e.account = 'processor' and t.at >= opens and t.at < opens + interval '1 day'
      and not exists (select 1 from jsonb_array_elements(rows) x where x ->> 'ref' = t.provider_ref)
    group by 1 loop
    bad := bad || jsonb_build_object('ref', r.ref, 'provider', null, 'ledger', r.cents);
  end loop;
  if (select coalesce(sum(e.cents), 0) from private.ledger_entries e) <> 0 then bad := bad || '{"ref": "ledger does not balance"}'::jsonb; end if;
  insert into private.reconciliations (day, matched, problems) values (for_day, good, bad)
  on conflict (day) do update set at = now(), matched = excluded.matched, problems = excluded.problems;
  if bad <> '[]' then
    insert into private.concerns (kind, detail) values ('reconciliation', for_day || ': ' || jsonb_array_length(bad) || ' differences');
  end if;
  return jsonb_array_length(bad);
end $$;
select cron.schedule('reconcile', '40 7 * * *', $$ select private.wake('pay?reconcile') $$);

-- Time passing ---------------------------------------------------------------------------------

create function private.advance_money() returns void
language plpgsql security definer set search_path = '' as $$
declare
  p record;
  soon interval := '12 hours';
begin
  for p in
    select x.id, x.state, x.goal, j.state as job_state, x.capture_before, x.kind from public.payments x join public.jobs j on j.id = x.job_id
    where not private.payment_busy(x.id) and (
      (x.state = 'planned' and x.goal <> 'void' and (x.authorize_at <= now() or x.goal = 'capture'))
      or (x.state = 'authorized' and (x.goal <> 'hold' or x.capture_before < now()
        or (x.capture_before < now() + soon and x.tried_at < now() - interval '4 hours')))
      or (x.state = 'failed' and x.goal <> 'void' and x.kind <> 'tip' and x.problem in ('declined', 'funds') and x.tries < 5 and x.tried_at < now() - interval '1 day')
      or (x.state = 'failed' and x.goal = 'void'))
    order by x.authorize_at limit 500
  loop
    begin
      -- Someone is changing it right now. The next round looks again.
      perform 1 from public.payments x where x.id = p.id and x.state = p.state and x.goal = p.goal for update skip locked;
      continue when not found;
      if p.state = 'failed' and p.goal <> 'void' then
        perform private.start_over(p.id);
      elsif p.state = 'authorized' and p.goal = 'hold' then
        if p.capture_before < now() then
          -- Gone. Set up a new one.
          update public.payments set state = 'planned', intent_ref = null, capture_before = null where id = p.id;
          perform private.advance_payment(p.id);
        elsif p.job_state = 'disputed' then
          -- The money has to be there to divide.
          perform private.set_goal(p.id, 'capture');
        else
          insert into private.money_ops (kind, payment_id, cents, card_id)
          select 'authorize', x.id, x.cents, c.id from public.payments x join public.cards c on c.user_id = x.customer_id and c.chosen and c.removed_at is null
          where x.id = p.id;
        end if;
      else
        perform private.advance_payment(p.id);
      end if;
    exception when others then
      raise warning 'payment % did not advance: %', p.id, sqlerrm;
    end;
  end loop;
  for p in select x.id from public.job_parts x join public.jobs j on j.id = x.job_id where x.state = 'submitted' and j.state = 'in_progress'
    and x.submitted_at < now() - make_interval(hours => private.setting_int('auto_release_hours')) limit 500 loop
    begin
      perform private.approve_part(p.id);
    exception when others then
      raise warning 'stage % was not approved: %', p.id, sqlerrm;
    end;
  end loop;
  for p in select e.id from public.earnings e where e.state = 'waiting' and e.available_at <= now() order by e.available_at limit 500 loop
    begin
      perform private.advance_earning(p.id);
    exception when others then
      raise warning 'earning % was not sent: %', p.id, sqlerrm;
    end;
  end loop;
  with over as (update private.payout_accounts a set paused = false where a.paused and a.hold_until <= now() returning a.account_ref)
  insert into private.money_ops (kind, ref) select 'resume_payouts', account_ref from over;
  delete from private.provider_events where at < now() - interval '60 days';
end $$;
select cron.schedule('advance-money', '*/5 * * * *', 'select private.advance_money()');

-- Pro ------------------------------------------------------------------------------------------

-- What the store says now. No date means no membership.
create function public.save_membership(member uuid, ends timestamptz default null, from_store text default null, will_renew boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.accounts a where a.user_id = member and a.status <> 'erased') then return; end if;
  if ends is null then
    update public.memberships m set until = least(m.until, now()), renews = false, checked_at = now() where m.user_id = member;
  else
    insert into public.memberships values (member, ends, from_store, will_renew) on conflict (user_id) do update
    set until = excluded.until, store = excluded.store, renews = excluded.renews, checked_at = now();
  end if;
  perform private.ping(member, 'pro', null);
end $$;

create table public.offer_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  message text not null check (length(trim(message)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index on public.offer_templates (user_id);
alter table public.offer_templates enable row level security;
create policy "members read their templates" on public.offer_templates for select to authenticated using (user_id = (select auth.uid()));
create policy "Pro members add templates" on public.offer_templates for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.am_pro()));
create policy "Pro members change templates" on public.offer_templates for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and (select public.am_pro()));
create policy "members delete their templates" on public.offer_templates for delete to authenticated using (user_id = (select auth.uid()));
grant select, delete, insert (id, name, message), update (name, message) on public.offer_templates to authenticated;

create function private.require_pro() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_pro(auth.uid()) then raise exception 'pro_required' using errcode = '42501'; end if;
  return auth.uid();
end $$;

create function public.my_months() returns table (month date, net_cents bigint, jobs int, offers int, won int)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_pro();
begin
  return query select m::date,
    (select coalesce(sum(e.net_cents - e.refunded_cents), 0)::bigint from public.earnings e where e.worker_id = me and date_trunc('month', e.earned_at) = m),
    (select count(*)::int from public.jobs j where j.worker_id = me and j.state = 'completed' and date_trunc('month', j.completed_at) = m),
    (select count(distinct o.job_id)::int from public.offers o where o.worker_id = me and date_trunc('month', o.sent_at) = m),
    (select count(distinct o.job_id)::int from public.offers o where o.worker_id = me and o.state = 'accepted' and date_trunc('month', o.sent_at) = m)
  from generate_series(date_trunc('month', now()) - interval '5 months', date_trunc('month', now()), interval '1 month') m order by 1;
end $$;

create function public.my_clients() returns table (customer_id uuid, name text, jobs int, net_cents bigint, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_pro();
begin
  return query select j.customer_id, p.display_name, count(*)::int,
    (select coalesce(sum(e.net_cents - e.refunded_cents), 0)::bigint from public.earnings e join public.jobs k on k.id = e.job_id where e.worker_id = me and k.customer_id = j.customer_id),
    max(j.completed_at)
  from public.jobs j join public.profiles p on p.user_id = j.customer_id
  where j.worker_id = me and j.state = 'completed' and not private.blocked(me, j.customer_id)
  group by 1, 2 order by 5 desc limit 200;
end $$;

-- Finished jobs older than this are for Pro. Money records are not limited: people need those for taxes.
create function private.history_from() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select case when private.is_pro(auth.uid()) then '-infinity'::timestamptz else now() - make_interval(days => private.setting_int('free_history_days')) end
$$;
grant execute on function private.history_from to authenticated;
alter policy "both sides read their job" on public.jobs
  using (customer_id = (select auth.uid()) or (worker_id = (select auth.uid())
    and (state not in ('completed', 'cancelled') or state_since > (select private.history_from()))));

-- Mileage and expenses, for the worker's own records ---------------------------------------------

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  on_day date not null check (on_day between '2020-01-01' and '2100-01-01'),
  kind text not null check (kind in ('miles', 'expense')),
  miles numeric(6, 1) check (miles > 0),
  cents int check (cents between 1 and 10000000),
  note text not null default '' check (length(note) <= 200),
  created_at timestamptz not null default now(),
  check ((kind = 'miles') = (miles is not null) and (kind = 'expense') = (cents is not null))
);
create index on public.expenses (user_id, on_day desc);
alter table public.expenses enable row level security;
create policy "members read their expenses" on public.expenses for select to authenticated using (user_id = (select auth.uid()));
create policy "members add expenses" on public.expenses for insert to authenticated with check (user_id = (select auth.uid()));
create policy "members delete their expenses" on public.expenses for delete to authenticated using (user_id = (select auth.uid()));
grant select, delete, insert (id, on_day, kind, miles, cents, note) on public.expenses to authenticated;

grant execute on function public.ask_for_more, public.take_back_extra, public.answer_extra, public.submit_stage, public.approve_stage, public.job_money,
  public.tip_job, public.retry_payment, public.drop_tip, public.choose_card, public.remove_card, public.may_add_card, public.may_set_up_payouts,
  public.payout_status, public.decide_dispute, public.refund_payment, public.retry_refund, public.retry_money, public.may_check, public.am_pro, public.my_months, public.my_clients to authenticated;
grant execute on function public.claim_money, public.finish_money, public.note_intent, public.find_intent, public.find_payer, public.save_payer, public.save_card,
  public.find_payout_account, public.save_payout_account, public.refresh_payout_account, public.note_payout, public.event_seen, public.event_done, public.note_bank_dispute, public.note_refund_failed,
  public.reconcile, public.save_membership to service_role;
