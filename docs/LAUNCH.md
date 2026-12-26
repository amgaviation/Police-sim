# Launch

What only the owner can do, in order. Prices are from each company's own page on December 25, 2026, in US dollars. "Not shown" means the page gave no number. Check again before you pay.

`DOMAIN` is your real domain and `REF` is a Supabase project's reference. Real keys go only where a step says. Never in this repository, which is public.

## What it costs

| What                        | Price                                                                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Before you start            | Apple $99 a year, Google $25 once, a domain, an attorney                                                                      |
| Every month                 | Supabase Pro from $25, Vercel Pro $20 a seat, a Twilio toll-free number $2.15, Resend free to 3,000 emails, then $20          |
| Each card payment           | 2.9% + $0.30, taken out of our share                                                                                          |
| Each worker paid that month | $2, and 0.25% + $0.25 for each payout                                                                                         |
| Each worker checked         | ID $1.50 (first 50 free). Background check from $29.99, and court and state fees on top                                       |
| Each 1099                   | $2.99 to the IRS, $1.49 to a state                                                                                            |
| Each text                   | About $0.013 with the phone company's fee                                                                                     |
| Pro, $19.99                 | Apple keeps 15% if you join its Small Business Program. Check Google's rate. RevenueCat is free under $2,500 a month, then 1% |
| Pictures checked            | $1 for 1,000                                                                                                                  |
| App builds                  | 15 for each phone kind free, then $19 a month                                                                                 |

On a $45 job at 15%, our share is $6.75. The card fee takes about $1.61 and the payout $0.35, before the $2 for the worker's month. A $29.99 check takes many jobs to earn back.

## 1. Settle the legal side first

Nothing below is worth paying for until an attorney has said yes to these.

- [ ] Form a company, and get its EIN and a business bank account.
- [ ] **Holding customers' money.** We charge the card when work is done and pay the worker up to 48 hours later. Ask whether any state sees that as money transmission. This can change the design (D-011).
- [ ] **Workers as contractors.** Ask about each state you open in. California and others have their own tests.
- [ ] **Background checks.** The notices, waiting times, and records under the FCRA, and which past offenses may count in which city and state.
- [ ] **Face scans.** Stripe's ID check includes one. Illinois, Texas, and Washington have their own laws. Ask whether you must offer another way.
- [ ] **Charges that repeat.** Repeating and weather jobs charge by themselves. Many states have automatic-renewal rules.
- [ ] **1099s.** With our setup the platform files them (D-009).
- [ ] **Sexual abuse material.** Federal law makes you report it to NCMEC. Register there and agree who does it.
- [ ] Sales tax on services, insurance, and what records you must keep after someone deletes their account.
- [ ] Have the attorney finish the four drafts, including every part in brackets: `/terms`, `/privacy`, `/worker-agreement`, `/cancellation`. Then take away the "requires attorney review" marks.
- [ ] Have license rules checked for each state. All of them are blocked until a person approves each one in the console with its official page.

## 2. Names and accounts

- [ ] Buy the domain. Put the name, bundle ID, and domain in `packages/shared/identity.json`. **The bundle ID can never change after the first upload.**
- [ ] Make mailboxes that people read: `support@DOMAIN`, `privacy@DOMAIN`, `review-hire@DOMAIN`, `review-work@DOMAIN`.
- [ ] Get a [D-U-N-S number](https://developer.apple.com/help/account/membership/D-U-N-S/) for the company. Free, and it can take weeks.
- [ ] [Apple Developer Program](https://developer.apple.com/programs/enroll/), as an organization. It wants a working website on your domain.
- [ ] [Google Play Console](https://play.google.com/console/signup), as an organization. A personal account first needs 12 testers for 14 days in a row.
- [ ] Join Apple's [Small Business Program](https://developer.apple.com/app-store/small-business-program/) before the first sale. Look for Google's version too.
- [ ] On GitHub: Settings, Rules, require these checks on `main`: `check`, `database`, `security`, `static-analysis`, `CodeQL`.

## 3. The backend: Supabase

You need **two projects**: one for testing, and a fresh one for real members. Never switch the test one to live keys: it remembers test cards, test workers, and test money, and the ledger cannot be emptied. Do steps 3 to 7 with the test project, then steps 3 to 6 again for the real one.

- [ ] Make the project on the [Pro plan](https://supabase.com/pricing), in the US, on Postgres 17. A second project adds about $10 a month. On the real one, turn on point-in-time recovery ($100 a month for 7 days) before real money moves.
- [ ] From this repository: `pnpm exec supabase login`, `pnpm exec supabase link --project-ref REF`, `pnpm exec supabase db push`, `pnpm exec supabase functions deploy`.
- [ ] In the SQL editor, so the database can wake the functions:
      `select vault.create_secret('https://REF.supabase.co/functions/v1', 'functions_url');`
- [ ] Settings in the dashboard. They do not come from `config.jsonc`:

| Where                   | Setting                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth, URLs              | Site URL `https://DOMAIN`. Allowed redirect: `illdoit://sign-in` (your own scheme)                                                                 |
| Auth, Email             | On. Confirm email on. Confirm both addresses on a change. Code length 6, life 600 seconds                                                          |
| Auth, Phone             | On, any provider: our own hook sends the text. Code length 6, life 600 seconds                                                                     |
| Auth, Hooks             | Before user created `private.before_new_member`. Send email `private.send_email`. Send SMS `private.send_code_by_text`. All are Postgres functions |
| Auth, Rate limits       | Emails and texts: the highest it allows, because our own limits decide. The rest as they are                                                       |
| Auth, Multi-factor      | Authenticator app on. Phone off                                                                                                                    |
| Auth, Notifications     | On for email, phone, password, linked accounts, and factor changes                                                                                 |
| Auth, Audit logs        | Writing to the database off. It would keep email addresses                                                                                         |
| Auth, Attack protection | Captcha: Turnstile, with the secret key from step 4                                                                                                |
| Realtime                | Public access off                                                                                                                                  |
| Storage                 | Largest upload 50 MB or more                                                                                                                       |

- [ ] Check three things we could not check locally: a code request without the captcha is refused, `cf-connecting-ip` arrives with requests (our limits use it), and all three hooks fire.

## 4. The services

Each has a test mode. The test project gets test keys and `APP_ENV=preview`. The real one gets live keys, its own webhooks with their own signing secrets, and `APP_ENV=production`.

- [ ] **Stripe** ([Connect](https://stripe.com/connect), [Identity](https://stripe.com/identity)). Turn on Connect as a platform that sets its own prices, with Accounts v2 and the recipient configuration. Turn on Apple Pay, Google Pay, and tax forms. Stripe reviews platforms: tell them you hold money until work is approved. Make these keys: publishable, secret, and one restricted key that can only read Identity.
      Webhooks, each with its own signing secret:

| Address                                                      | Events                                                                       |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `https://REF.supabase.co/functions/v1/hook/payments`         | Your account: `payment_intent.*`, `charge.dispute.*`, `refund.*`, `payout.*` |
| The same address again, for connected accounts               | `account.*`, `payout.*`                                                      |
| The same address a third time, as a "thin" event destination | `v2.core.account*`, for connected accounts                                   |
| `https://REF.supabase.co/functions/v1/hook/identity`         | `identity.verification_session.*`                                            |

- [ ] **Checkr** ([sign up](https://checkr.com/pricing)). They check your business before you can order. Choose a package with your attorney. Webhook: `https://REF.supabase.co/functions/v1/hook/background`.
- [ ] **RevenueCat** ([sign up](https://www.revenuecat.com)). One entitlement called `pro`. One offering, set as current, with a monthly package. Sandbox access: **Allowed App User IDs only**, or test purchases give real Pro. Then add the user IDs of your own test accounts and, before a store review, of both review accounts, or their test purchases give nothing. You find an ID in the console, on the person's page. Webhook: `https://REF.supabase.co/functions/v1/hook/membership`, signed.
- [ ] **Twilio** ([sign up](https://www.twilio.com)). Buy a toll-free number, have it verified, and put it in a Messaging Service. Allow a few weeks. Make an API key, not the main token.
- [ ] **Resend** ([sign up](https://resend.com)). Verify the domain: SPF, DKIM, and DMARC.
- [ ] **AWS** ([Rekognition](https://aws.amazon.com/rekognition/)). A user that may only call `rekognition:DetectModerationLabels`.
- [ ] **Cloudflare Turnstile** ([sign up](https://www.cloudflare.com/application-services/products/turnstile/)). Free. A widget for `DOMAIN`. The site key goes on the website, the secret key into Supabase Auth.
- [ ] **Google Cloud** ([console](https://console.cloud.google.com)). Turn on Maps SDK for Android and Play Integrity. Limit the maps key to your Android app. Make a service account for Play Integrity.
- [ ] **Firebase** ([console](https://console.firebase.google.com)), free, in the same Google Cloud project. Add an Android app with your bundle ID and download `google-services.json`. Make a key for the FCM v1 service account. Without both, no Android phone gets a notification.
- [ ] **Expo** ([sign up](https://expo.dev)). In `apps/mobile`: `npx eas-cli login`, then `eas init`. It cannot write to our config by itself, so copy the project's ID into `EAS_PROJECT_ID` everywhere it is asked for. Turn on enhanced security for push, and make an access token. Then `eas credentials` for Apple's push key and Google's FCM v1 key.
- [ ] **Weather and addresses** need no account.

### Function secrets

Put them in a file outside this folder, then `pnpm exec supabase secrets set --env-file THE_FILE`, then delete it. `.env.example` says what each one is.

`APP_ENV=production` and every provider: `PROVIDER_PAYMENTS=stripe`, `PROVIDER_IDENTITY=stripe_identity`, `PROVIDER_BACKGROUND=checkr`, `PROVIDER_SMS=twilio`, `PROVIDER_PUSH=expo`, `PROVIDER_EMAIL=resend`, `PROVIDER_MAPS=census`, `PROVIDER_WEATHER=nws`, `PROVIDER_IMAGE_MODERATION=rekognition`, `PROVIDER_MEMBERSHIP=revenuecat`, `PROVIDER_ATTESTATION=platform`, `PROVIDER_CAPTCHA=turnstile`.

`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRETS` (all three payment endpoints, with commas between), `STRIPE_IDENTITY_KEY`, `STRIPE_IDENTITY_WEBHOOK_SECRETS`, `CHECKR_API_KEY`, `CHECKR_PACKAGE`, `PRIVACY_EMAIL`, `REVENUECAT_SECRET_KEY`, `REVENUECAT_WEBHOOK_SECRET`, `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_MESSAGING_SERVICE_SID`, `RESEND_API_KEY`, `EMAIL_FROM`, `EXPO_ACCESS_TOKEN`, `NWS_USER_AGENT`, `AWS_REKOGNITION_REGION`, `AWS_REKOGNITION_KEY_ID`, `AWS_REKOGNITION_SECRET`, `APPLE_TEAM_ID`, `APPLE_SIGN_IN_KEY_ID`, `APPLE_SIGN_IN_KEY`, `GOOGLE_PLAY_SERVICE_ACCOUNT`, `GOOGLE_CLOUD_PROJECT_NUMBER`, `SITE_URL`. Only during a store review: `REVIEW_SIGN_IN`.

## 5. The website: Vercel

- [ ] Make a project from this repository with the folder `apps/web`. The [Pro plan](https://vercel.com/pricing), because this is a business.
- [ ] Production settings: `APP_ENV=production`, every `PROVIDER_` line above, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` (the publishable key), `TURNSTILE_SITE_KEY`, `APPLE_TEAM_ID`, `ANDROID_CERT_SHA256` (from step 6, then deploy again).
- [ ] Point the domain at it. Open `/support`, `/privacy`, and `/delete-account`.
- [ ] Make yourself the first owner. Sign in once at `/admin`, then in the SQL editor:
      `insert into private.staff (user_id, role) select id, 'owner' from auth.users where email = 'YOU@DOMAIN';`
      Sign in again and set up your authenticator app. Give a second person a finance or owner role: refunds over $200 need two people.

## 6. The apps

- [ ] Apple, for your bundle ID: turn on Sign in with Apple, Push Notifications, Associated Domains, App Attest, In-App Purchase, and Apple Pay with the merchant ID `merchant.` and your bundle ID. Make a Sign in with Apple key (`.p8`). Turn Apple on in Supabase Auth with the bundle ID as the client ID.
- [ ] Both stores: make the app, sign their paid-apps agreements, add bank and tax details, and make one monthly subscription for $19.99. It must match `pro_monthly_cents` in the console. Connect both to RevenueCat.
- [ ] Fill in two environments on Expo, as "plain text" or "sensitive", not "secret", because the build reads them on your computer too. `preview` points at the test project with test keys. `production` points at the real one. Both need: every `PROVIDER_` line, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`, `EAS_PROJECT_ID`, `GOOGLE_SERVICES_JSON` (a file), `STRIPE_PUBLISHABLE_KEY`, `REVENUECAT_IOS_KEY`, `REVENUECAT_ANDROID_KEY`, `GOOGLE_MAPS_ANDROID_KEY`, `GOOGLE_CLOUD_PROJECT_NUMBER`, `TURNSTILE_SITE_KEY`, `APPLE_SIGN_IN=on`. Leave `GOOGLE_SIGN_IN` off until you have set Google up and tried it on real phones.
- [ ] For the phones in step 7: `eas build --profile preview --platform ios`. For Android, `eas build --profile preview-store --platform android`, then upload it to internal testing in the Play Console: Google proves a phone and sells Pro only to apps that came from its store. A test build refuses a live Stripe key. A production build also refuses any stand-in and `com.example`.
- [ ] Copy the SHA-256 fingerprint from Play Console, App signing, into `ANDROID_CERT_SHA256` on Vercel.

## 7. Try it on real phones

None of this could be checked while building. Use an iPhone and an Android phone, the test project, and test keys.

- [ ] Sign in with an email code, and with Apple. The Cloudflare check opens and closes by itself.
- [ ] Notifications arrive with the app closed, and open the right screen.
- [ ] A worker shares how far away they are with the phone locked. It stops when the job starts.
- [ ] Both maps draw. Take a photo and a 30-second video. Send the video on a weak signal.
- [ ] Force-quit, turn on airplane mode, open the app: your jobs are there.
- [ ] Pay with a test card, one that is declined, one that needs the bank, Apple Pay, and Google Pay.
- [ ] Buy Pro in the sandbox, and cancel it.
- [ ] An ID check, a background check, a payout, a refund, and a bank dispute, all in test mode. The console's daily check finds nothing wrong.
- [ ] Delete an account. Apple's settings no longer list the app.
- [ ] VoiceOver and TalkBack through posting and booking. The largest text size.
- [ ] A weather job against the real forecast.

## 8. The stores

- [ ] Take the pictures again on those phones. Fill in both listings from `store/listing.md`, and the privacy forms from `store/privacy.md`.
- [ ] Set `REVIEW_SIGN_IN`, sign in once with both review accounts, run `scripts/review-accounts.sql` in the real project, add both IDs in RevenueCat, and paste `store/review-notes.md`.
- [ ] Record the two videos those files ask for.
- [ ] Apple also asks about encryption (only what is exempt), content rights, and whether you are a trader in the EU.
- [ ] Check that the real project is empty of test data, and that every key in it is live. `eas build --profile production --platform all`, then `eas submit --profile production --platform all`. Google's starts as a draft for internal testers.
- [ ] After approval, take `REVIEW_SIGN_IN` away and delete both review accounts.

## 9. Open the doors

- [ ] Start in one city. In the console, Settings, switch `Service area` off everywhere, then on for each ZIP code you open. It covers every kind of work, and work in people's own words. Searching and signing up work everywhere.
- [ ] Find workers first, about ten for each common job, or customers will find nobody.
- [ ] Childcare, senior help, and driving people stay off until you decide.
- [ ] Decide the invite reward. It is $0, and it comes out of your money.
- [ ] Watch the console every day: reports, held jobs, license checks, stuck payments. `docs/RUNBOOK.md` says what to do.
