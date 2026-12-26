# Runbook

For whoever keeps it running. The console is at `https://DOMAIN/admin`.

## Every day

1. **Home.** Anything marked urgent first: someone may be in danger. Answer reports the same day.
2. **Money.** Nothing should be stuck, and last night's check against Stripe should find no problems.
3. **Checks and licenses.** Workers are waiting to start.
4. **Jobs.** Held ones wait for a person to choose a tier. Disputes hold someone's money.

## Changing something

- **Fees, times, limits:** console, Settings. New prices never touch jobs already booked. A new customer fee pauses repeating jobs until each customer agrees.
- **Turn a kind of work off:** console, Settings, switches: everywhere, one state, or one ZIP code. It stops new posts and offers at once. Jobs already booked go on. `Service area` does the same for a whole place. Profile pages follow within a minute or so.
- **New terms:** change the pages and `terms_version` together. Everyone is asked again, and repeating jobs pause until they agree.
- **Code:** open a pull request. All CI checks must pass. Then, in this order: `supabase db push`, `supabase functions deploy`, Vercel (by itself, on merge), and `eas build` if the app changed. The database has to work with the app people already have, so add first and remove later.

## When something breaks

| What you see                       | Look at                                                                                                                              | Do                                                                                                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nobody gets codes                  | `select channel, problem, count(*) from private.outbox where sent_at is null group by 1, 2;`                                         | Check Resend or Twilio, then the `send` function's log. Once it works, receipts and notices up to two days old go out by themselves within an hour. Codes older than 10 minutes do not |
| "Too many codes"                   | `email_total_day` and `sms_total_day` in Settings                                                                                    | Someone may be pumping texts. Look at the numbers before you raise it                                                                                                                  |
| Payments stuck                     | Console, Money. `select kind, state, problem, count(*) from private.money_ops where state in ('waiting', 'stuck') group by 1, 2, 3;` | Fix the cause, then Try again in the console. Doing it twice is safe                                                                                                                   |
| The daily check finds a difference | Console, Money                                                                                                                       | Compare the line with Stripe. Never change the ledger: it refuses. Ask a developer for a correcting entry                                                                              |
| No weather jobs in a storm         | Console, a "No fresh forecast" item. `select * from private.weather_places where problem is not null;`                               | Check `NWS_USER_AGENT` and api.weather.gov. Nothing is booked on an old forecast                                                                                                       |
| Nothing happens by itself          | `select jobname, status, return_message from cron.job_run_details join cron.job using (jobid) order by start_time desc limit 30;`    | Check that `functions_url` is in the vault                                                                                                                                             |
| Everything is slow                 | Supabase, Reports, slowest queries                                                                                                   | A bigger machine is a setting and a short restart. Then run `pnpm test:load` against the slow part                                                                                     |
| A provider is down                 | Their status page                                                                                                                    | Work waits and tries again. To stop new bookings, turn the categories off                                                                                                              |
| A bad version of the app           | Expo and the stores                                                                                                                  | Stop the rollout in Play Console. In App Store Connect, pause the phased release, then send a fixed build                                                                              |

## If something was exposed

1. Turn off the way in: replace the key where it was made, then `supabase secrets set`. Order: Supabase secret key, Stripe, Checkr, the rest.
2. Sign everyone out if sessions may be exposed: rotate the JWT signing key in Supabase.
3. Write down when and what. The audit log (console, Log) shows what staff did.
4. Call the attorney the same day. Every state has its own deadline for telling people.
5. For a key in this repository: replace it first. Taking it out of git is not enough, because the repository is public.

## Emergencies

- **Someone is in danger:** tell them to call 911. Suspend the other person in the console, with a reason. Keep the job, messages, and photos: do not delete either account.
- **The police ask for data:** do not send anything yet. Take their name, badge number, and a written request to the attorney.
- **Child sexual abuse material:** do not copy or forward it. Hold the photo, suspend the account, and report to NCMEC's CyberTipline.

## Backups

Supabase copies the database every day, and to the minute with point-in-time recovery. Photos are not in those copies. Practice once before launch: restore into a second project and open the console. After a real restore, run the daily check against Stripe before you let anyone book: `select private.wake('pay?reconcile');`

## People leaving the team

Console, Team, remove their role. Then take them out of Supabase, Vercel, Stripe, GitHub, Expo, Apple, and Google. Replace any key they held.
