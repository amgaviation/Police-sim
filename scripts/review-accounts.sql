-- Two accounts for the stores' reviewers, far from real members. Run it in the hosted project's SQL editor after both have signed in once.
-- Replace DOMAIN first. To take them away again, delete both accounts in the app.
do $$
declare
  hire uuid := (select id from auth.users where email = 'review-hire@DOMAIN');
  work uuid := (select id from auth.users where email = 'review-work@DOMAIN');
begin
  if hire is null or work is null then raise exception 'Sign in once with each account first.'; end if;
  insert into private.review_members values (hire), (work) on conflict do nothing;
  update public.verifications set recheck_by = null where user_id in (hire, work);
  update auth.users set phone = case id when hire then '19075550100' else '19075550101' end, phone_confirmed_at = now() where id in (hire, work);
  update public.accounts set adult_attested_at = now(), terms_version = private.setting_text('terms_version'), terms_accepted_at = now(),
    work_terms_version = private.setting_text('work_terms_version'), work_terms_accepted_at = now() where user_id in (hire, work);
  update public.profiles set display_name = case user_id when hire then 'Review Hire' else 'Review Work' end where user_id in (hire, work);
  insert into public.addresses (user_id, label, line1, city, state, zip) select hire, 'Home', '1 Example Rd', 'Ketchikan', 'AK', '99950'
    where not exists (select 1 from public.addresses where user_id = hire);
  insert into public.verifications (user_id, kind, status) values (work, 'identity', 'passed') on conflict (user_id, kind) do update set status = 'passed';
  insert into public.worker_profiles (user_id, about, state, zip, radius_miles) values (work, 'A test account for the app stores.', 'AK', '99950', 10) on conflict (user_id) do nothing;
  insert into public.worker_hours (worker_id, weekday, starts, ends) select work, d, '08:00', '19:00' from generate_series(0, 6) d
    where not exists (select 1 from public.worker_hours where worker_id = work);
  insert into public.worker_services (worker_id, service_id, pricing, rate_cents, minutes) values (work, 'mow-lawn', 'fixed', 4500, 60) on conflict do nothing;
  update public.worker_profiles set status = 'active' where user_id = work and status = 'draft';
end $$;
