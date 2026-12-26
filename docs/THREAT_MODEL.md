# Threat model

Written before the schema (S3). Method: STRIDE over the data flows below. Every control names the phase that builds it. Until that phase is done, the control does not exist. Targets: OWASP ASVS Level 2 and MASVS.

## What we protect

| Asset                                                                     | Harm if lost                        |
| ------------------------------------------------------------------------- | ----------------------------------- |
| Home addresses, live location, access notes (gate codes, "key under mat") | Physical danger, burglary, stalking |
| Money in flight, ledger, payout destination                               | Theft, insolvency                   |
| Identity, background, and license status                                  | Discrimination, FCRA liability      |
| Chat, photos, reviews                                                     | Privacy, harassment                 |
| Admin power                                                               | All of the above                    |
| Service secrets and webhook keys                                          | All of the above                    |

## Who attacks

- **Stranger** with the public key and no account.
- **Member** abusing the API directly, not the app.
- **Counterparty** on a real job: overcharging, stalking, false disputes, taking payment off-platform.
- **Thief** holding a stolen phone, session, or card.
- **Insider** with an admin account.
- **Supply chain**: a compromised package or CI action.

## Trust boundaries

1. Phone or browser to Supabase API. **The client is never trusted.** The publishable key is public.
2. API role to Postgres. RLS and grants decide.
3. Edge Functions to Postgres using the secret key, which bypasses RLS. Code here must check permission itself.
4. Providers to our webhooks.
5. Admin console to admin functions.
6. CI and build to stores.

## Threats and controls

| ID   | Threat                                                         | Control                                                                                                                                                                                                                  | Phase           |
| ---- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| TM1  | Member reads another member's row by ID                        | RLS on every table; default grants revoked; a test fails if any table lacks RLS; two-user tests per table                                                                                                                | 1 (defaults), 3 |
| TM2  | Member writes a status, price, or role column directly         | No client update grants on state or money tables; changes only through functions that check actor and state                                                                                                              | 3, 4            |
| TM3  | Exact address leaks before booking                             | Address in its own table, readable only by the owner and the booked worker while the job is active; the feed carries a coarse point computed on the server                                                               | 3, 4            |
| TM4  | Repeated distance queries triangulate a home                   | Points sit 1 to 2 miles off the middle of the ZIP code, by a secret offset fixed per person and ZIP code, and distances come in steps, so repeats reveal nothing new                                                     | 3, 4            |
| TM5  | Worker keeps address and location access after the job         | Access ends when the job closes, after a short window for disputes; live location is deleted, not archived                                                                                                               | 4               |
| TM6  | Photo metadata reveals a home                                  | Server strips metadata before a photo is readable by anyone else; originals are not kept                                                                                                                                 | 4               |
| TM7  | Guessing file URLs                                             | Private buckets, random names, short-lived signed URLs, storage policies tied to the job                                                                                                                                 | 3, 4            |
| TM8  | Double charge, double payout, or replayed request              | Idempotency keys with a unique constraint; row lock on the job; provider idempotency keys derived from our operation ID                                                                                                  | 5               |
| TM9  | Forged, replayed, or out-of-order webhook                      | Signature check on the raw body with timestamp tolerance; unique event ID; state re-read from the provider, not trusted from the event                                                                                   | 5, 6            |
| TM10 | Client alters the price                                        | Server computes every amount; the client sends the price it displayed and the server refuses a mismatch                                                                                                                  | 5               |
| TM11 | Ledger drifts from reality                                     | Append-only entries, database check that each transaction sums to zero, daily reconciliation with an alert                                                                                                               | 5               |
| TM12 | Stolen session changes the payout destination                  | Re-authentication, attestation, notice to old contact details, and a hold on our transfers after a change. Stripe's own payouts pause too                                                                                | 5, 6            |
| TM13 | Stolen cards used with a colluding worker                      | Velocity limits, payout delay for new workers, provider fraud signals, block hiring yourself or a linked account                                                                                                         | 5, 6            |
| TM14 | Unlicensed worker takes licensed work                          | Tier check inside the offer and booking functions, not the app; unknown rule means blocked; expiry re-checked at booking and start                                                                                       | 3, 4, 6         |
| TM15 | Prohibited job posted as "Something else"                      | Held until given a tier; keyword and image checks; reports                                                                                                                                                               | 3, 6            |
| TM16 | Harassment or stalking through chat or rebooking               | Block applies on the server to search, offers, chat, and invites, both ways; no phone numbers                                                                                                                            | 4, 6            |
| TM17 | Payment moved off-platform                                     | Pattern detection warns both sides; repeated attempts go to moderation                                                                                                                                                   | 6               |
| TM18 | Account takeover through email code or SMS                     | Rate limits by account and address, short expiry, single use, a check that a person is asking (D-059)                                                                                                                    | 3               |
| TM19 | Phone verification used to pump SMS costs                      | US numbers only, limits per device, number, and address, and a daily spend cap                                                                                                                                           | 3, 6            |
| TM20 | Token theft from the device                                    | SecureStore (Keychain / Keystore); short access tokens; rotation with reuse detection; sign out everywhere                                                                                                               | 3               |
| TM21 | Scripted or modified app                                       | Attestation verified on the server for high-risk actions. It is a signal, never the only check                                                                                                                           | 6               |
| TM22 | Admin account compromised                                      | MFA level checked in every admin function; separate roles; second approver for large refunds; audit log no role can edit                                                                                                 | 6               |
| TM23 | Admin reads personal data without cause                        | Sensitive reads need a reason and are logged; photos open only while held, reported, or with the job; nobody acts on their own case                                                                                      | 6               |
| TM24 | Personal data in logs, push, or crash reports                  | Structured logger with an allow-list of fields; push text carries no address or message body                                                                                                                             | 3, 7            |
| TM25 | Background report contents stored                              | No column exists for it; the webhook handler keeps an allow-list of fields                                                                                                                                               | 6               |
| TM26 | Secret committed to this public repository                     | `.gitignore`, secret scan in CI over the new history                                                                                                                                                                     | 1               |
| TM27 | Malicious dependency or CI action                              | Frozen lockfile, one-day release delay, install scripts limited to a named list, actions pinned by commit, read-only CI token, audit, static analysis                                                                    | 1               |
| TM28 | Fake provider reaches production                               | Unset means fake, and production refuses fakes; CI proves both apps refuse                                                                                                                                               | 1               |
| TM29 | Stored script injection in admin through user content          | Framework escaping, no raw HTML, strict script policy on admin                                                                                                                                                           | 6               |
| TM30 | Clickjacking, content sniffing                                 | Security headers on every web response                                                                                                                                                                                   | 1               |
| TM31 | Search or feed used to exhaust the database                    | Page limits, indexed geo queries, statement timeout, rate limits                                                                                                                                                         | 3, 8            |
| TM32 | Deletion used to escape a dispute, or data kept after deletion | Deletion waits for open jobs and money; then personal data is erased and only required financial records stay, unlinked from the profile. Open reports wait up to 30 days; suspended people leave scrambled keys (D-043) | 6               |
| TM33 | Weather data wrong or replayed, so visits trigger falsely      | One trigger per plan and storm, monthly visit limit, stale data ignored, customer notified with a skip window                                                                                                            | 7               |
| TM34 | Review extortion or retaliation                                | Both reviews hidden until both are in or 14 days pass                                                                                                                                                                    | 4               |
| TM35 | Realtime channel leaks another job's chat or location          | Private channels only; join checks membership of the job; two-user tests per channel                                                                                                                                     | 4               |
| TM36 | Definer function used to skip row-level security               | Empty search path, no signed-out access, actor checked inside; database tests enforce the first two                                                                                                                      | 1, 3            |
| TM37 | Verified account shared, rented, or sold                       | Selfie check against the ID at random and on new devices; one payout account per person                                                                                                                                  | 6               |
| TM38 | Another app claims our URL scheme and catches a sign-in link   | Universal links and app links for sign-in, PKCE, single-use codes                                                                                                                                                        | 3               |
| TM39 | Key leaked and never replaced                                  | Rotation steps for every key in the runbook; two valid keys during a change                                                                                                                                              | 9               |
| TM40 | Store, build, or update account taken over                     | Hardware-key MFA on store, build, and hosting accounts; signed updates; least access                                                                                                                                     | 9               |
| TM41 | Someone links their sign-in to a victim's account              | Link only while signed in, after re-authentication; verified emails only; notice to the owner                                                                                                                            | 3               |
| TM42 | Referral rewards farmed with fake accounts                     | Reward only after a paid, completed, undisputed job; one per verified person and card                                                                                                                                    | 7               |
| TM43 | Faked arrival or fake job timer                                | Arrival is shown as a claim, checked against coarse location; photos and customer approval decide pay                                                                                                                    | 4               |
| TM44 | Worker takes jobs only to collect addresses, then drops them   | Address shown shortly before the start on taken jobs; drops after viewing are limited and flagged                                                                                                                        | 4               |
| TM45 | Job details left on a shared phone                             | Drafts, unsent messages, and waiting photos are deleted on sign-out; access notes are never saved; photo copies are deleted once sent; loaded data lives in memory only                                                  | 4               |
| TM46 | Signed-out lookups used to map where workers live              | Distance steps from a blurred point only (TM4); no ZIP code, address, or coordinates; first name on the block; results capped. 600 an hour for each internet address                                                     | 4               |
| TM47 | Worker gives a friend's name to the background check           | The name and birthday on a clean report must match the checked ID; a mismatch goes to a person as urgent                                                                                                                 | 6               |
| TM48 | Lock-screen text or a stolen push token gives something away   | Fixed wording with no address or message text; tokens tied to a live session and unreadable by members; sent through Expo with an access token                                                                           | 7               |
| TM49 | A plan charges someone who forgot about it                     | Price, limit, and terms shown before; a notice for every visit; 2 hours to cancel free; pauses itself when the card, fee, or address changes                                                                             | 7               |
| TM50 | Someone follows a worker, or learns where they live            | Points only while on the way to that customer, by the worker's choice, never before or after; one row, deleted at the start                                                                                              | 7               |
| TM51 | A lost or shared phone shows an address or messages            | What is kept for places with no signal is encrypted, with its key in the Keychain or Keystore; never backed up; gone at sign-out and after 14 days; no money or checks in it                                             | 8               |
| TM52 | One slow lookup stops everyone                                 | Load test with 100,000 jobs; nothing waits for alerts or rechecks; long runs work in batches; statement time limits                                                                                                      | 8               |

## Accepted risks

- Workers learn the address of a job they are booked for. That cannot be avoided; TM5 limits how long.
- A determined pair can still exchange contact details in person.
- The emergency button depends on the phone's own calling. It is not a monitored service, and the app must say so.

## Review triggers

Update this file when adding a table with personal data, a provider, a webhook, an admin power, or a way to move money.
