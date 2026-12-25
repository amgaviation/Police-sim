# Privacy answers for the stores

What the app sends off the phone, worked out from the code. Nothing is used for ads or tracking, and there is no analytics or crash reporting tool in the app. Change this file and both forms if that changes.

**Tracking: no. Encrypted on the way: yes. People can ask for deletion: yes, in the app and at `https://DOMAIN/delete-account`.**

## App Store: privacy labels

Everything below is linked to the person and used for App Functionality. No other purpose applies.

| Apple's name            | What it is here                                                                 |
| ----------------------- | ------------------------------------------------------------------------------- |
| Name                    | The name others see                                                             |
| Email Address           | Signing in, receipts, notices                                                   |
| Phone Number            | Checked once. Never shown to members                                            |
| Physical Address        | Where the job is                                                                |
| Payment Info            | Taken by Stripe inside the app. We keep the brand, last four digits, and expiry |
| Other Financial Info    | What someone paid, earned, and was paid out                                     |
| Precise Location        | Only if a worker chooses to show a customer how far away they are               |
| Coarse Location         | The ZIP code someone types                                                      |
| Emails or Text Messages | Chat in the app                                                                 |
| Photos or Videos        | Pictures of a job                                                               |
| Audio Data              | The sound in a video of a job                                                   |
| Customer Support        | What someone writes when they report a problem or a person                      |
| Other User Content      | Job descriptions, answers, reviews, notes, saved homes, vehicles, and pets      |
| Search History          | No. Searches are answered and not kept                                          |
| User ID                 | Our own number for the account                                                  |
| Device ID               | The address for notifications, and proof that the phone runs our app            |
| Purchase History        | Whether someone has Pro, and jobs they paid for                                 |
| Sensitive Info          | The result of a background check, if someone does work that needs one           |

Leave out "Search History", contacts, browsing, health, usage data, and diagnostics.

**For the owner to decide:** a background check's result is "passed" or "failed", without the reason. Apple's list for Sensitive Info does not name it. Declaring it is the careful answer.

**Also for the owner and the attorney:** Stripe's and Checkr's own pages, opened from the app, take ID pictures, a face scan, a birth date, a Social Security number, and bank details. They never reach us, and those companies have their own notices. Apple counts what a partner collects in your app, so ask whether to add Sensitive Info for the face scan and Other Financial Info for bank details. License numbers, which we do keep, are under Other User Content and Google's Other info.

## Google Play: Data safety

"Shared" is no for everything but one: Stripe, Checkr, Supabase, and the others work for us, and what one member sees of another is something the member chose to do. **Address is shared**, for app functionality: the US Census Bureau turns a job's street address into a point on the map, and it does not work for us.

| Google's name                | Collected | Required or optional | Purposes                                             |
| ---------------------------- | --------- | -------------------- | ---------------------------------------------------- |
| Name                         | Yes       | Required             | App functionality, Account management                |
| Email address                | Yes       | Required             | App functionality, Account management                |
| User IDs                     | Yes       | Required             | App functionality, Account management                |
| Address                      | Yes       | Required             | App functionality                                    |
| Phone number                 | Yes       | Required             | Fraud prevention, security, and compliance           |
| User payment info            | Yes       | Required             | App functionality                                    |
| Purchase history             | Yes       | Required             | App functionality                                    |
| Other financial info         | Yes       | Required             | App functionality                                    |
| Approximate location         | Yes       | Required             | App functionality                                    |
| Precise location             | Yes       | Optional             | App functionality                                    |
| Other in-app messages        | Yes       | Optional             | App functionality, Fraud prevention                  |
| Photos                       | Yes       | Optional             | App functionality                                    |
| Videos                       | Yes       | Optional             | App functionality                                    |
| Voice or sound recordings    | Yes       | Optional             | App functionality                                    |
| Other user-generated content | Yes       | Required             | App functionality                                    |
| Other info                   | Yes       | Optional             | Fraud prevention (whether a background check passed) |
| Device or other IDs          | Yes       | Required             | App functionality, Fraud prevention                  |

## Google Play: foreground service

Type: **location**. Use case: **background location updates, user-initiated location sharing**. The app never asks for location "all the time".

- What it does: "A worker who is driving to a job can tap Show them. The customer then sees how far away the worker is. A notification stays up while it runs, and it stops when the worker starts the job or taps Stop."
- If it is interrupted: "The customer stops seeing the worker get closer, and may think they are not coming."
- The video: record a real phone. Open a booked job as the worker, tap I'm on my way, tap Show them, allow location, go to the home screen, show the notification, come back, tap Stop showing it.
