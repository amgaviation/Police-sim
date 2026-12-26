-- Deny by default. Later migrations must grant each privilege explicitly.
-- Without this, anon and authenticated can read new tables in public, and service_role can
-- rewrite any of them, including records that must be append-only.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
-- PUBLIC's execute right on functions is a global default, so it cannot be revoked per schema.
alter default privileges for role postgres
  revoke execute on functions from public;

-- Server-only helpers and tables live here. The API never exposes this schema.
create schema private;
revoke all on schema private from public, anon, authenticated;
