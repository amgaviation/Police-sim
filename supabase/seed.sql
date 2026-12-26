-- Runs on this computer only, after the migrations.

-- Where this computer's database reaches its own Edge Functions.
select vault.create_secret('http://supabase_kong_illdoit:8000/functions/v1', 'functions_url');

-- What the local stand-in for the payment provider remembers. It never exists on a real server.
create table private.fake_records (
  id text primary key,
  kind text not null,
  data jsonb not null,
  at timestamptz not null default clock_timestamp()
);
alter table private.fake_records enable row level security;
create function public.fake_put(id text, kind text, data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into private.fake_records (id, kind, data) values (fake_put.id, fake_put.kind, fake_put.data)
  on conflict on constraint fake_records_pkey do update set data = excluded.data
$$;
create function public.fake_list(of_kind text, only_id text default null, since timestamptz default '-infinity') returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select r.data || jsonb_build_object('id', r.id, 'at', r.at) from private.fake_records r
  where r.kind = of_kind and (only_id is null or r.id = only_id) and r.at >= since order by r.at limit 1000
$$;
grant execute on function public.fake_put, public.fake_list to service_role;
