/** 1234 cents is $12.34. */
export const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const moment = (at: string) =>
  new Date(at).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/New_York',
  }) + ' ET';
/** outside_payment becomes Outside payment. */
export const plain = (code: string) =>
  (code.charAt(0).toUpperCase() + code.slice(1)).replaceAll('_', ' ').replaceAll('-', ' ');
export const statesWords: Record<string, string> = {
  held: 'Held',
  open: 'Open',
  booked: 'Booked',
  en_route: 'On the way',
  in_progress: 'In progress',
  submitted: 'Waiting for approval',
  disputed: 'Disputed',
  completed: 'Finished',
  cancelled: 'Cancelled',
  expired: 'Expired',
};
const refusals: Record<string, string> = {
  not_allowed: 'Your role can’t do that, or your sign-in ran out.',
  reason_required: 'Write at least 10 characters about why.',
  note_required: 'Write at least 10 characters about why.',
  not_possible_now: 'Someone already dealt with this. Refresh the page.',
  not_found: 'That isn’t here. Check the spelling.',
  staff_account: 'They’re on the team. An owner has to take them off first.',
  about_you: 'This one is about you, so someone else has to decide.',
  license_rule_required: 'Approve a license rule for that state and trade first.',
  under_18: 'Their ID says they’re under 18, so the account stays suspended.',
  expired: 'That license has expired.',
  read_source_first: 'Open the official page and tick the box first.',
  tier_required: 'Pick a tier, and a trade for licensed work.',
  bad_value: 'One of the values isn’t right.',
  bad_amount: 'That’s more than was paid.',
  zip_not_in_state: 'That ZIP code isn’t in that state.',
  last_owner: 'There has to be at least one owner.',
  already_waiting: 'There’s already a decision waiting on this.',
  second_person_needed: 'Someone else has to approve what you asked for.',
};
export const refusal = (message: string) =>
  refusals[message] ??
  (/rate limit|only request this after/i.test(message)
    ? 'Too many tries. Wait a minute.'
    : /expired or is invalid|invalid totp/i.test(message)
      ? 'That code isn’t right, or it ran out.'
      : /duplicate|violates/i.test(message)
        ? 'That’s already there, or one of the values isn’t allowed.'
        : 'That didn’t work. Try again.');
/** The only grounds for taking a review's words down. */
export const reviewRules: [string, string][] = [
  ['threat', 'Threat'],
  ['hate', 'Hate'],
  ['private_details', 'Private details'],
  ['sexual', 'Sexual'],
  ['not_this_job', 'Not about this job'],
];
