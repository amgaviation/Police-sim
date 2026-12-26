import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js';

const words: Record<string, string> = {
  captcha_failed: 'We couldn’t tell that a person is asking. Try again.',
  otp_expired: 'That code is wrong or has expired. Check it, or send a new one.',
  over_email_send_rate_limit: 'Too many codes sent. Wait a few minutes, then try again.',
  over_sms_send_rate_limit: 'Too many codes sent. Wait a minute, then try again.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
  email_address_invalid: 'That email doesn’t look right. Check it for a typo.',
  validation_failed: 'That doesn’t look right. Check it for a typo.',
  phone_exists: 'That number is already on another account.',
  user_banned: 'This account is closed. Contact support for help.',
};
const sentence = new Set([
  'Use a US mobile number.',
  'Too many codes. Try again later.',
  'Sign up with Apple, Google, or your email.',
]);

/** What the server's own refusals mean. Each says what to do next. */
const refusals: Record<string, string> = {
  sign_in_required: 'Sign in first.',
  not_a_person: 'We need that check before we can send a code. Try again.',
  account_closed: 'This account is closed. Contact support for help.',
  adult_required: 'Confirm that you’re 18 or older first, under You.',
  terms_required: 'Our terms changed. Read and agree to them first, under You.',
  terms_changed: 'The terms were just updated. Open them again, then agree.',
  work_terms_required: 'Agree to the worker agreement first, on your work page.',
  no_contact_details:
    'Leave out phone numbers, email addresses, and links. You can talk in the app once there’s an offer or a booking.',
  no_outside_payment:
    'Leave out other ways to pay. Payment goes through the app, so both of you are covered.',
  your_own: 'You wrote this one yourself, so there’s nothing to report.',
  not_said_here: 'That reads like a threat or abuse, so it wasn’t sent. Say it another way.',
  bad_name: 'That name can’t be used. Try another.',
  id_first: 'Do your ID check first.',
  already_done: 'This is already done.',
  in_review: 'A person is looking at your last one. We’ll email you.',
  jobs_open:
    'You have a job booked or under way. Finish or cancel it first, then close your account.',
  staff_account: 'This is a staff account. Ask the owner to take it off the team first.',
  not_found: 'We can’t find that anymore.',
  photo_refused: 'That can’t go on here. Try another.',
  not_checked: 'We couldn’t check that photo just now. Try again in a minute.',
  not_real_app: 'We couldn’t confirm this phone. Update the app from the store, then try again.',
  name_required: 'Add your name first, under You.',
  phone_required: 'Add your phone number first, under You.',
  address_required: 'Pick an address.',
  zip_unknown: 'We don’t know that ZIP code. Check the numbers.',
  zip_not_in_state: 'That ZIP code isn’t in that state. Check both.',
  bad_time: 'That time has passed or is too far off. Pick another.',
  bad_price: 'Check the price. It has to be at least $5.',
  bad_answer: 'One of the answers doesn’t fit. Check them again.',
  not_offered_here: 'We don’t offer this near that address yet.',
  pricing_not_allowed: 'This job can’t be priced that way. Pick another.',
  not_allowed: 'We can’t take this kind of job. Nothing was sent.',
  too_many: 'That’s the limit for now. Try again later.',
  too_many_drops: 'You’ve dropped several jobs lately, so send an offer for this one instead.',
  not_possible_now: 'This job has moved on since you opened it.',
  job_gone: 'Someone else got this job, or it was taken down.',
  offer_gone: 'That offer isn’t open anymore.',
  offer_time_passed: 'That start time has passed. Ask them for a new one.',
  already_sent: 'This was already sent, before your last change.',
  blocked: 'You two can’t work together anymore. Report a problem instead.',
  head_out_first: 'Tap “I’m on my way” first, so we know you went.',
  price_changed: 'The price just changed. Check the new one, then try again.',
  time_not_in_window: 'Pick a time inside the customer’s window.',
  worker_not_cleared: 'This person can’t take this job right now.',
  worker_busy: 'That time was just taken. Pick another.',
  worker_unavailable: 'This person isn’t taking instant bookings right now.',
  too_far: 'That address is outside the area this person covers.',
  too_early: 'It’s too early for that.',
  note_required: 'Add a sentence about what happened.',
  reason_required: 'Pick a reason.',
  window_closed: 'The time for this has passed.',
  chat_closed: 'This chat is closed.',
  already_reviewed: 'You’ve already reviewed this job.',
  no_qualified_service: 'You need a passed ID check for at least one of your services.',
  not_your_job: 'This isn’t yours to change anymore.',
  camera_off: 'Camera access is off. Turn it on in your phone’s settings, or pick a photo instead.',
  too_large: 'That photo is too large.',
  not_a_photo: 'We couldn’t read that photo. Try another.',
  not_stored: 'That didn’t upload. Try again.',
  not_a_video: 'We couldn’t read that video. Try another.',
  video_too_long: 'That video is too long. Keep it under 30 seconds.',
  video_too_large: 'That video is too large. Record a shorter one.',
  too_many_videos: 'Two videos is the most you can add here.',
  card_required: 'Add a card first. It’s only charged once the work is done.',
  too_many_declines: 'Your card was turned down several times today. Try again tomorrow.',
  unpaid: 'An earlier job still needs to be paid. Open it to fix the payment.',
  shared_card: 'You and this person have used the same card, so you can’t book each other.',
  needs_stages: 'Work over a day is paid in stages. Split the price into at least two.',
  bad_stages: 'Check the stages. They have to be in order and add up to your price.',
  payment_not_ready:
    'The customer’s card hasn’t gone through yet. We’ve told them. Don’t start until it has.',
  money_moving: 'A payment is going through right now. Try again in a minute.',
  bad_hours: 'Enter the hours you worked, up to the hours that were booked.',
  card_in_use: 'This card pays for a job that isn’t finished. Add another card first.',
  bad_amount: 'Check the amount.',
  sign_in_again: 'Sign in again first, so we know it’s you.',
  not_a_worker: 'Set up where you work first.',
  pro_required: 'This is part of Pro.',
  card_not_saved: 'That card wasn’t saved. Try again, or use another.',
  bank_not_confirmed: 'Your bank didn’t confirm it. Try again, or use another card.',
  already_decided:
    'Our team already looked at this job and decided. Contact support if something is still wrong.',
  place_in_plan: 'A repeating job uses this place. End that first, or change the address instead.',
  bad_weather: 'Check the weather part. That amount doesn’t fit this kind of job.',
  bad_plan: 'Check the days and times. Something doesn’t fit.',
  they_said_no: 'They already said no to this. Ask someone else.',
  plan_gone: 'This isn’t open to you anymore.',
  bad_code: 'That code doesn’t work. Check it with whoever sent it.',
  code_too_late: 'Codes only work in your first two weeks, before your first finished job.',
  location_off:
    'Location is off for this app. Turn it on in your phone’s settings to share how far you are.',
  provider_problem: 'Our payment service isn’t answering. Try again in a few minutes.',
  phone_only: 'This works in the phone app, not in a browser.',
};

/** Database errors are plain objects, not Error instances. */
const messageOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';

/** True when the server refused for this reason. */
export const refusedFor = (error: unknown, reason: string) => messageOf(error) === reason;

/** True when the server knows something about the account that this phone has not heard yet. */
export const isAboutAccount = (error: unknown) =>
  ['terms_required', 'work_terms_required', 'account_closed'].includes(messageOf(error));

/** True when the action needs a sign-in from the last few minutes. */
export const needsSignIn = (error: unknown) => messageOf(error) === 'sign_in_again';

/** The many ways a phone says that nothing answered. */
export const isOffline = (error: unknown) =>
  isAuthRetryableFetchError(error) ||
  /network request failed|failed to fetch|fetch failed|load failed|failed to send a request|unable to upload|internet connection|unable to resolve host/i.test(
    messageOf(error),
  );

/** What to tell someone when a request fails. */
export function explain(error: unknown): string {
  if (isOffline(error)) return 'No connection. Check your signal, then try again.';
  if (isAuthError(error)) {
    if (error.code && words[error.code]) return words[error.code] ?? '';
    if (sentence.has(error.message)) return error.message;
  }
  const refused = refusals[messageOf(error)];
  if (refused) return refused;
  return 'Something went wrong on our side. Try again in a moment.';
}
