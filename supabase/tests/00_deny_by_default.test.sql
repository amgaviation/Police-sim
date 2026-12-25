begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(7);

-- These two hold for every table and view that any later migration adds.
select is_empty(
  $$ select c.oid::regclass from pg_class c
     where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
       and c.relkind in ('r', 'p') and not c.relrowsecurity
       and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e') $$,
  'every application table has row-level security enabled');
select is_empty(
  $$ select c.oid::regclass from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
       and not coalesce(c.reloptions::text[] && array['security_invoker=true', 'security_invoker=on'], false)
       and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e') $$,
  'every public view runs with the caller''s permissions');

-- Prove the defaults on objects created the way a migration creates them.
create table public.probe (id int);
create function public.probe_fn() returns int language sql set search_path = '' as 'select 1';
select ok(not has_table_privilege('anon', 'public.probe', 'select'), 'anon cannot read a new table');
select ok(not has_table_privilege('authenticated', 'public.probe', 'select'), 'signed-in users cannot read a new table');
select ok(not has_function_privilege('anon', 'public.probe_fn()', 'execute'), 'anon cannot call a new function');
select ok(not has_function_privilege('authenticated', 'public.probe_fn()', 'execute'), 'signed-in users cannot call a new function');
select ok(not has_schema_privilege('authenticated', 'private', 'usage'), 'signed-in users cannot use the private schema');

select * from finish();
rollback;
