-- Hands waiting messages to the "send" Edge Function as soon as they are committed.

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Only the database and the function's caller header ever hold this, so nobody has to copy it anywhere.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'sender_key', 'Lets the database wake the sender.');

create function private.wake(called text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  functions_url text;
  once text := 'woke.' || regexp_replace(called, '[^a-z]', '_', 'g');
begin
  -- Nothing is sent before this transaction ends, so asking once is enough however much there is to do.
  if current_setting(once, true) = 'yes' then return; end if;
  perform set_config(once, 'yes', true);
  select decrypted_secret into functions_url from vault.decrypted_secrets where name = 'functions_url';
  -- Unset until the project is launched: see docs/LAUNCH.md.
  if functions_url is null then return; end if;
  perform net.http_post(
    url := functions_url || '/' || called,
    headers := jsonb_build_object('content-type', 'application/json', 'x-sender-key',
      (select decrypted_secret from vault.decrypted_secrets where name = 'sender_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000);
end $$;

create function private.on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.wake('send');
  return null;
end $$;
create trigger wake_sender after insert on private.outbox for each statement execute function private.on_message();

-- Takes a batch. A message that is not finished comes back later, with waits that grow to an hour, until it expires.
create function public.claim_messages(sender_key text)
returns table (id bigint, channel text, recipient text, subject text, body text, link text, replaces text)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from vault.decrypted_secrets v where v.name = 'sender_key' and v.decrypted_secret = claim_messages.sender_key) then
    raise exception 'wrong_sender_key' using errcode = '42501';
  end if;
  return query
  update private.outbox o
  set attempts = o.attempts + 1, next_try_at = now() + least(interval '20 seconds' * (o.attempts + 1) ^ 2, interval '1 hour')
  where o.id in (
    select w.id from private.outbox w
    where w.sent_at is null and w.next_try_at <= now() and w.expires_at > now() and w.attempts < 40
    -- Someone is waiting for a code. A notification can wait for the code.
    order by w.channel = 'push', w.id limit 100 for update skip locked)
  returning o.id, o.channel, o.recipient, o.subject, o.body, o.link, o.replaces;
end $$;

create function public.finish_message(message_id bigint, problem text default null, keep_body boolean default false) returns void
language sql security definer set search_path = '' as $$
  update private.outbox o
  set sent_at = case when finish_message.problem is null then now() end,
    problem = finish_message.problem,
    body = case when finish_message.problem is null and not keep_body then '' else o.body end
  where o.id = message_id
$$;
grant execute on function public.claim_messages, public.finish_message to service_role;

-- Deletes what is no longer needed: message text and phone numbers, counters, and used-up permissions.
create function private.sweep() returns void
language sql security definer set search_path = '' as $$
  delete from private.outbox where created_at < now() - interval '1 day' and (sent_at is not null or expires_at < now());
  delete from private.rate_counts where window_start < now() - interval '2 days';
  delete from private.sensitive_grants where expires_at < now();
$$;

select cron.schedule('retry-messages', '* * * * *', $$
  select private.wake('send') where exists (
    select 1 from private.outbox where sent_at is null and next_try_at <= now() and expires_at > now() and attempts < 40)
$$);
select cron.schedule('sweep', '17 * * * *', 'select private.sweep()');
select cron.schedule('recheck', '5 seconds', 'select private.recheck_some(3000) where exists (select 1 from private.rechecks)');
