begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(14);

-- Rules for every object any migration adds. Extension-owned objects are excluded.
create temp view app_class as
  select c.* from pg_class c
  where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
    and not exists (select 1 from pg_depend d where d.objid = c.oid and d.classid = 'pg_class'::regclass and d.deptype = 'e');
create temp view app_proc as
  select p.* from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e');

select is_empty(
  $$ select oid::regclass from app_class where relkind in ('r', 'p') and not relrowsecurity $$,
  'every table has row-level security enabled');
select is_empty(
  $$ select oid::regclass from app_class where relkind = 'v'
     and not coalesce(reloptions::text[] && array['security_invoker=true', 'security_invoker=on'], false) $$,
  'every view runs with the caller''s permissions');
select is_empty(
  $$ select oid::regclass from app_class where relkind in ('m', 'f') and relnamespace = 'public'::regnamespace $$,
  'public has no materialized views or foreign tables, which ignore row-level security');
select is_empty(
  $$ select oid::regclass from app_class where relkind in ('r', 'p', 'v')
     and (has_any_column_privilege('anon', oid, 'insert') or has_any_column_privilege('anon', oid, 'update')
       or has_table_privilege('anon', oid, 'delete') or has_table_privilege('anon', oid, 'truncate')
       or has_table_privilege('authenticated', oid, 'truncate')) $$,
  'signed-out users can write nothing, and no client can truncate');
select is_empty(
  $$ select oid::regprocedure from app_proc where prosecdef
     and not coalesce(proconfig @> array['search_path=""'], false) $$,
  'every definer function pins an empty search_path');
select is_empty(
  $$ select oid::regprocedure from app_proc where prosecdef and has_function_privilege('anon', oid, 'execute')
     -- These return only what a worker's public page shows, the states of a ZIP code, or a category name.
     and oid not in ('public.find_workers(text, text, text, integer)'::regprocedure, 'public.worker_page(uuid, text)'::regprocedure,
       'public.zip_states(text)'::regprocedure, 'public.zip_zone(text)'::regprocedure, 'public.not_offered_yet(text)'::regprocedure,
       'public.shared_trip(text)'::regprocedure) $$,
  'signed-out users can call no definer function that is not on the list');

-- Prove the defaults on objects created the way a migration creates them.
create table public.probe (id int);
create sequence public.probe_seq;
create function public.probe_fn() returns int language sql set search_path = '' as 'select 1';
create temp view api_role as select unnest(array['anon', 'authenticated', 'service_role']) as name;

select is_empty(
  $$ select name, p from api_role, unnest(array['select','insert','update','delete','truncate','references','trigger']) p
     where has_table_privilege(name, 'public.probe', p) $$,
  'no API role has any privilege on a new table');
select is_empty(
  $$ select name, p from api_role, unnest(array['usage','select','update']) p
     where has_sequence_privilege(name, 'public.probe_seq', p) $$,
  'no API role has any privilege on a new sequence');
select is_empty(
  $$ select name from api_role where has_function_privilege(name, 'public.probe_fn()', 'execute') $$,
  'no API role can call a new function');
select is_empty(
  $$ select name from api_role where has_schema_privilege(name, 'private', 'usage') $$,
  'no API role can use the private schema');

-- Prove the rules above catch violations, since they pass on an empty schema.
select isnt_empty(
  $$ select 1 from app_class where relname = 'probe' and not relrowsecurity $$,
  'the row-level security rule sees an unprotected table');
create function public.probe_definer() returns int language sql security definer as 'select 1';
grant execute on function public.probe_definer() to anon;
select isnt_empty(
  $$ select 1 from app_proc where prosecdef and has_function_privilege('anon', oid, 'execute') $$,
  'the definer rule sees a function open to signed-out users');
grant insert on public.probe to anon;
select isnt_empty(
  $$ select 1 from app_class where relkind = 'r' and has_any_column_privilege('anon', oid, 'insert') $$,
  'the write rule sees a table open to signed-out users');

revoke insert on public.probe from anon;
grant update (id) on public.probe to anon;
select isnt_empty(
  $$ select 1 from app_class where relkind = 'r' and has_any_column_privilege('anon', oid, 'update') $$,
  'the write rule sees a single column open to signed-out users');

select * from finish();
rollback;
