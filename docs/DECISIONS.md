# Decisions

Newest last. Locked decisions are in `SPEC.md` section 1 and need the owner's approval to change.

**D-001 Repository.** The owner chose this repository for I'll Do It. The previous project was removed earlier and remains in git history at `6243ee3`. Work happens on `claude/relaxed-einstein-gifax3`.

**D-002 Toolchain.** pnpm workspaces, Node 22.13+, TypeScript 6.0 (typescript-eslint and Expo SDK 58 do not support 7 yet), React 19.3.0 and React Native 0.88.2 (the versions Expo SDK 58 pins). Only one copy of React Native may exist in the monorepo.

**D-003 `.ts` in relative imports inside `packages/shared`.** Expo loads `app.config.ts` through Node's own TypeScript support, which needs full file names.

**D-004 Provider default is fake, and production refuses fakes.** A forgotten variable therefore stops a production build. `scripts/check-fake-guard.sh` proves it for both apps.

**D-005 Database denies by default.** The first migration removes the automatic grants on new tables, sequences, and functions. Later migrations grant each privilege by name. Server-only objects go in the `private` schema.

**D-006 Payers use Stripe `Customer` objects.** Checked 2026-12-25: https://docs.stripe.com/payments/mobile/accept-payment says the Payment Sheet does not support customer-configured Accounts and only supports `Customer`. The saved-card part of the same page also shows an Accounts v2 tab, so the page conflicts with itself. Rechecked in Phase 5 with the same result, so we follow the explicit limitation.

**D-007 Worker accounts.** Accounts v2 with the `recipient` configuration and the `stripe_balance.stripe_transfers` capability (https://docs.stripe.com/connect/accounts-v2). Phase 5 pins API version `2026-12-16.endive`. Still unconfirmed until a test account exists: reading a v2 account's bank through the v1 endpoint, and the error code for cancelling a hold that is already cancelled.

**D-008 Authorization windows.** Stripe lists about 5 days for merchant-initiated Visa and 7 for other major cards (https://docs.stripe.com/payments/place-a-hold-on-a-payment-method). Authorizing a saved card 48 hours before a job is merchant-initiated, so the shorter window applies. Code reads `capture_before`.

**D-009 1099 responsibility.** With the platform collecting fees and setting pricing, Stripe's page says the platform files the applicable forms (https://docs.stripe.com/connect/tax-reporting). Stripe's tax reporting produces them, but the duty is the platform's. Goes in `LAUNCH.md`.

**D-010 Local backend.** Verified in this environment with Docker on Supabase CLI 3.8.0. Set `SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io` if the default image registry rate-limits. The native runtime is the fallback without Docker; it is experimental and will not run as root (https://supabase.com/docs/guides/local-development/docker-and-native-runtimes).

**D-011 Holding customer money.** Capturing at completion and paying the worker later may raise state money-transmission questions. An attorney must confirm the structure before live payments. Goes in `LAUNCH.md`.

**D-012 Design.** The owner picked direction 2, The Block. Place does the work: a drawn street, and a plan of your own lot. One green accent, Gabarito for headings and prices, Figtree for everything read or tapped. Tokens live in `packages/shared/src/design.ts`, components in `apps/mobile/src/ui`.

**D-013 Platform conventions.** The tab bar, headers, back gestures, and haptics are the system's own on each platform, so iOS follows Apple's guidance and Android follows Material. Brand lives in color, type, drawings, and wording. Labels use sentence case on both platforms, which differs from Apple's title-style buttons, so the voice stays the same everywhere. Appearance follows the phone's setting; there is no switch in the app.

**D-014 Patched `domutils`.** `react-native-svg` pulls in a version with two high advisories and no patched release on its line. `pnpm-workspace.yaml` forces 4.1.2. That library supplies its own replacement for every function `domutils` provides, so the override does not change how drawings render. Remove it once `react-native-svg` updates.

**D-015 Dispute and instant-take defaults.** Set by the build, not the owner: a 72-hour dispute window after completion, instant take off unless the customer turns it on, and addresses shown from 24 hours before the start. All are database settings.

**D-016 Catalog source.** `packages/shared/catalog` writes the first catalog migration, and a test keeps them equal. After launch the database is the source of truth and admins edit it there.

**D-017 Tier choices are ours, not law.** Any service that some state might license is tier 3, which blocks it until a person approves an official rule. That is deliberately strict. Lowering a tier or approving a rule needs a person who has checked the source.

**D-018 Codes are sent by our own sender.** Auth's text and email codes go to `private.outbox`, and the database wakes the `send` Edge Function as each one is committed. This allows our own limits, US numbers only, and a fake that needs no keys. The database makes the key the function is called with, so nobody handles it. Sent text is erased at once, and rows are deleted after a day.

**D-019 Email first, phone second.** An account starts with Apple, Google, or an email code. A phone number is added afterwards and is needed before posting or taking a job. A phone number alone cannot open an account, because numbers get reassigned.

**D-020 Session storage.** The session lives in the Keychain or Keystore, split into parts, because some iOS releases refuse values over about 2 KB. It stays on the device and is not restored from a backup.

**D-021 What counts as a recent sign-in.** Only a code or an outside account. Passwords are refused outright and only staff can enroll an authenticator, because either could be added from a stolen session. Auth's own email limits are set high on purpose: `private.send_email` applies ours, and refuses a change before anyone is emailed.

**D-022 Accepted for now.** Auth's `/otp` tells a caller who sets `create_user: false` whether an email has an account. The app never sets it. Closing this needs a proxy in front of Auth. Guessing a code is limited per internet address only, so a captcha is needed before launch (TM18).

**D-023 Places are ZIP codes.** Distances start from the middle of a ZIP code, from public US Census data. The point kept for a person or a job is moved 1 to 2 miles by a secret offset, and distances are shown in steps ("within 5 miles"), so comparing many of them does not give away the ZIP code (TM3, TM4). Radius checks allow 3 extra miles for this. Job times use the clock at the address, which also comes from the ZIP code. The state comes from the ZIP code too, because it decides which license rules apply. An exact point for an address needs a maps provider and is only for the booked worker.

**D-024 One channel per member.** The database tells a member's own private channel that something changed, and the phone then reads what it is allowed to. No job or chat has a channel, so there is none to leak or to remove people from (TM35). Live projects must switch off public access in the Realtime settings.

**D-025 Photos go through our server.** The phone sends a JPEG to the `photo` function, which copies only what is needed to draw it. Originals are never stored, and clients cannot write to the bucket (TM6, TM7).

**D-026 Held jobs.** "Something else" opens by itself only when its words clearly mean work in the home or with pets, at tier 2. Prohibited words are refused. Everything else waits for a person, and so does a normal job whose text mentions gated or prohibited work, or whose state has no approved license rule. The word list is ours and is a first filter, not a guarantee.

**D-027 Blocking ends plans, not work.** Blocking someone cancels what the two have booked but not started, under the same rules as cancelling it by hand, and closes offers and invites between them. Work under way or waiting for approval stays, so it can be finished, approved, or reported. A worker who blocks a customer to get out of a booking still has it counted as a dropped job.

**D-028 A worker's no-show claim has to be earned.** They must have set out, and the waiting time counts from the later of the start and when they set out. Too many claims in 30 days flags the worker for a person to look at.

**D-029 A resend is the same request or it is refused.** The phone picks each new record's ID. The same ID with the same content is answered as before; with different content it fails, and the app opens what arrived the first time.

**D-030 The database decides, one function pays.** Every move of money is a row in `private.money_ops`, written in the same transaction as the job change that caused it. The `pay` function takes rows, asks Stripe, and reports back. The row's ID is Stripe's idempotency key, and a retry after a lost answer looks up what happened before asking again, because Stripe forgets keys after a time. The app can ask for a payment to be retried, never for an amount.

**D-031 Money defaults.** Set by the build, not the owner, and all database settings: late cancellation and no-show fees are off (0%), with a $50 ceiling if turned on; a new worker's first 3 paid jobs wait 72 hours after approval; payouts pause 72 hours after a bank change; tips are open for 30 days, up to $500; Pro costs $19.99 a month as a placeholder, because the real price is set in the stores; free accounts see 90 days of finished jobs. Earnings and receipts are never hidden, because people need them for taxes.

**D-032 Stages.** Work longer than a day is offered in stages, each with its own price, hold, approval, and transfer. A hold for a later stage is placed shortly before that stage. The last stage is handed in with the job itself.

**D-033 The share is fixed at booking.** Commission is copied onto the job when it is booked. Joining or leaving Pro changes later bookings only.

**D-034 Who carries a loss.** When a customer goes to their bank instead of us, the platform carries the loss and the worker is paid once the work is approved, whether the dispute ended before or after that. Staff can decide otherwise: a refund on a payment the bank already took back sends no money to the customer, only takes the worker's share back, up to what the bank took. When a refund comes after the worker was paid, the transfer is reversed first, and what cannot be taken back is recorded as owed by the worker and taken from later earnings.

**D-035 Same card, two accounts.** Nobody can book a worker whose account shares a card with theirs. Members of one household who share a card therefore cannot hire each other, which is accepted.

**D-036 Pro in test builds.** Our server does not tell a store test purchase (sandbox, TestFlight, internal testing) from a real one. RevenueCat decides who may use them, under Project Settings, General, Sandbox testing access, and its default is "Anybody" (https://www.revenuecat.com/docs/projects/sandbox-access). Before launch it must be "Allowed App User IDs only", with the test and review accounts listed. A step in `LAUNCH.md`.

**D-037 Background decisions are made at the provider.** A report that needs a person is opened and decided in Checkr's own dashboard, which also sends the pre-adverse and adverse notices. We store a status and one of our own words, never what a report says (TM25).

**D-038 Staff sign in with two steps, every 12 hours.** The console needs an email code and an authenticator app, and the database checks both on every call, so the console's own code is not what protects the data. The session is in a cookie that only `/admin` receives and no script can read. Opening a member's record needs a reason, which is logged with the name of the person who gave it.

**D-039 Two people for large refunds.** What was already refunded on a payment counts toward the limit, so splitting a refund does not avoid the second person.

**D-040 What a video is checked by.** The picture check cannot read video, so the phone sends four stills with it and the server checks those. A changed app could send stills from something else. So a person watches every video from anyone who has not finished a job yet, and anyone who sees a video can report it. Checking the video itself needs a paid AWS service that reads from an S3 bucket, and can be added behind the same interface.

**D-041 A video is copied, not edited.** The stored file starts empty, and the server copies in only what describes and holds the picture and sound. Phones record where they were as an extra track among the picture data, so removing labels is not enough. A file the server does not fully understand is refused. Sound stays, because a noise is often the problem being shown.

**D-042 Legal pages read the settings.** Fees, hours, and days on the public pages come from the database, so they cannot disagree with what the app charges. The texts are drafts by the build and say so on the page.

**D-043 Who comes back.** Erasing an account that was suspended, or that owes us money, leaves scrambled keys: name with birthday, and for suspended people also email, phone, and card. They are made with a secret in the vault and deleted after `ban_memory_days` (3 years). The same email is suspended at once. A name, number, or card goes to a person, because those can belong to someone else.

**D-044 A report outlives its subject for a while.** A report keeps a copy of the words it is about, so taking a message down does not remove the evidence. An open report or urgent concern delays erasing by at most `report_wait_days` (30).

**D-045 A clean background report has to be about the person we checked.** Its name and birthday must match the ID. Otherwise a person decides, and the worker waits. Only the first given name counts, without accents. Neither name nor birthday is stored, only the key.

**D-046 Threats inside a review.** The stars count at once. Words that match the threat list wait for a person, who shows them if they are an account of what happened. Nothing is held for being negative.

**D-047 What staff may open.** A photo opens for trust staff only while it is held or reported, or within an hour of opening its job with a written reason. Exact searches by email or ID are logged. Nobody decides about themselves or a job they were on. Only an owner makes a service easier to get into or changes the amount that needs a second approver. Refunds to one customer within 30 days are added up for that amount.

**D-048 Leaving with money open.** Suspended and closing members can still set up payouts and pay what they owe, so nobody's earnings are stuck. Someone who owes us can still leave. Our payment provider keeps the payout account and its own tax records.

**D-049 A plan makes ordinary jobs.** A repeating or weather plan holds no money and no state of its own beyond on, paused, or ended. Each visit is a normal job with its own hold, approval, and review. Visits are made 7 days ahead, or when a storm is about to end. A plan that cannot go on (card, address, new fee) pauses itself and says why, instead of failing again and again.

**D-050 The regular person agrees once, then is booked.** Someone asked for every visit sees the price, days, town, and distance, and says yes to all of it. After that visits are booked for them without asking, and they cancel single ones like any job. If the customer's address moves to another ZIP code, the person is asked again. A no counts for that plan, and three in a month stop that customer from asking them at all. When they can't make one, the customer's own choice decides: others may take it, or it is skipped.

**D-051 What counts as a storm.** The National Weather Service publishes forecasts by the hour but no measured snowfall in the same service, so we add up what it says about each hour and keep the last word on hours that have passed. Hours with less than 6 dry hours between them are one storm. A visit is booked when the total is reached and the storm ends within 12 hours. It moves if the storm goes on, and is called off if the total drops below 80% of what was asked. Cold works the other way around: the visit comes before it. Two booked storms that grow into one keep one visit. Visits already made follow the forecast even when the plan is paused or ended. A forecast older than 14 hours starts nothing.

**D-052 Two hours to say no.** A visit a plan booked by itself can be cancelled free for 2 hours, even inside the late-cancellation window, unless the worker has set out.

**D-053 What a notification may say.** A first name, the kind of job, a price, a time, and what happened. Never an address, a ZIP code, or the words of a message. New-job alerts wait until morning unless the job is for right now. Turning a topic off stops the notification, not the list in the app. A title someone typed themselves is shown as "Your job". When no phone can be reached, or it turns out to be gone, the ones that matter go by email. Each phone's address counts only while the sign-in that brought it is good.

**D-054 Rewards come from us.** An invite reward is a partial refund to a card the member already paid with, booked against our own account. The worker's share and commission stay as they were. The amount is what the setting said when the friend joined. It is earned when the friend's first job is paid and can no longer be disputed, and a card seen on another account, or one that already earned a reward before its owner left, earns nothing. For that we keep a scrambled code of the card as long as we do for people we suspended. The setting is $0, so nothing is promised or paid today.

**D-055 Finding the door without Google.** Google lets coordinates be kept for 30 days and asks for its name next to them. The US Census Bureau's lookup is free, needs no key, and has no such rule. It works from number ranges, so a pin can be a few houses off. The minutes shown are our own rough guess from the distance. iPhones draw Apple's map, Android draws Google's when the build has a key, and otherwise we draw a road.

**D-056 Location only on the way.** A worker chooses to show how far they are, job by job. "While using the app" is enough, because sharing starts in the app. The server keeps one point per job, replaces it each time, and deletes it when they start, when the job ends, or after an hour of silence. The customer sees distance from the start, but a pin only once the worker is about three quarters of a mile from where they set out, which is often their home. Starting a job from miles away leaves a note for staff with the distance, and the app and privacy policy say so.

**D-057 What has to be exact, and what may lag.** Who may take a job is always worked out on the spot. What profile pages list is stored, and after a change to a switch, a service, or a license rule it catches up within a minute or so, because one switch can touch every worker in the country. Ratings are added up as reviews appear. People nearby are told about a new job a few seconds after it is posted, by a separate run, so the person posting never waits for it.

**D-058 The load test.** `pnpm test:load` seeds 100,000 jobs, 5,000 workers, and 20,000 customers, a fifth of them around one ZIP code. It passes when 150 people doing something every two seconds or so get 95% of answers within 0.8 seconds, console pages open within 3 seconds, the server's own runs finish long before the next one starts, 20 people taking one job leave one winner, and a storm over 1,000 plans makes exactly 1,000 visits. It runs by hand, not in CI, because shared CI machines give different times each run. The numbers are from one 4-core machine running everything, not from a hosted project.

**D-059 Checking that a person asks for a code.** Cloudflare Turnstile, free, which Supabase Auth checks itself. Most people see nothing. In the app it runs on a page of our own website, because it needs a web page. This also ends most of D-022: asking whether an address has an account now costs a solved check each time.

**D-060 Ending Sign in with Apple.** Apple requires the link to be revoked when an account is deleted, which takes a token we can get only within five minutes of signing in. So signing in with Apple counts only once that token is stored. It is used once, when the account is erased, and then blanked.

**D-061 Guests can look, but not without end.** 600 searches for workers an hour by one member, or from one internet address without signing in. A home's whole block of newer addresses counts as one. Phone companies put many people behind one address, so it cannot be much lower. The address is stored scrambled, for two days.

**D-062 What the phone remembers.** Jobs, plans, messages, places, and who is signed in are kept on the phone, so a worker at a door with no signal still has the address. The file is encrypted with a key in the Keychain or Keystore, sits in the cache folder, holds 80 answers for up to 14 days, and is deleted at sign-out. Cards, earnings, payouts, checks, and licenses are never in it. A job's own price is. If the server ended the session while the app was closed, the next start clears everything the last person left. Changes still need a signal, and what someone typed stays put until it is sent.

**D-063 The website asks Auth from the visitor's browser.** Auth counts tries by internet address. If our server asked for everyone, one person's wrong codes would lock everyone out. Entering the console's code still goes through our server, so its cookie is never readable by a script, with ten tries in ten minutes for each address. Someone with many addresses could still slow down console sign-in for a few minutes. Staff already signed in would not notice.

**D-064 One try stores a picture.** The picture check runs first, then one upload at a time may store the file, so a second one cannot swap it afterwards.

**D-065 How a store reviewer gets in.** There are no passwords, and reviewers cannot read a mailbox. While `REVIEW_SIGN_IN` is set, addresses that start with "review" on our own domain take a fixed code, 20 tries an hour for all of them together. The answer is an ordinary code, so nothing else about signing in changes. Both accounts are in a ZIP code far from members. The setting comes off after the review.

**D-066 Android's release check is off.** It wants every optional part of every library, and one of Stripe's is only given to card issuers, so the build cannot finish with it on. Our own checks run in CI.

**D-067 Where we work is its own switch.** `Service area` covers every kind of work and posts in people's own words, by state and ZIP code. A switch stops new posts and offers. It never touches a job that is already booked, because two people are counting on it.

**D-068 Two hosted projects.** One for testing and one for members. The database remembers the payment provider's test records, and the ledger only grows, so a test project can never become the real one.

**D-069 Run the release build before every release.** Shrinking changes what is in an Android app, so a development build proves little about it. `npx expo prebuild --platform android`, `./gradlew :app:assembleRelease`, and open it on a phone or an emulator. The first one we ran closed at once.
