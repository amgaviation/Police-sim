import { cents, formatUsd, type JobState, type Question } from '@illdoit/shared';

/** $45, or $45.50 when there are cents. */
export const usd = (amount: number) => formatUsd(cents(amount)).replace(/\.00$/, '');
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Distances come in steps, so this is the most it could be: within 5 miles. */
export const within = (miles: number) => `within ${count(miles, 'mile')}`;
export function listed(items: string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')}${items.length > 2 ? ',' : ''} or ${items.at(-1) ?? ''}`;
}

export const pricingNames: Record<string, string> = {
  fixed: 'One price',
  hourly: 'By the hour',
  per_visit: 'Per visit',
  offers: 'Open to offers',
};
/** The same, inside a sentence: Pay one price, by the hour, or by offer. */
export const payWays: Record<string, string> = {
  fixed: 'one price',
  hourly: 'by the hour',
  per_visit: 'per visit',
  offers: 'by offer',
};
/** What a worker charges: $45, $30 an hour, or Makes offers. */
export function rateWords(pricing: string | null, amount: number | null): string {
  if (amount === null) return 'Makes offers';
  return pricing === 'hourly'
    ? `${usd(amount)} an hour`
    : pricing === 'per_visit'
      ? `${usd(amount)} a visit`
      : usd(amount);
}
/** What a job pays: $45, $60 for 2 hours, or Open to offers. */
export function priceWords(price: number | null, hours: number | null): string {
  if (price === null) return 'Open to offers';
  return hours === null ? usd(price) : `${usd(price)} for ${count(hours, 'hour')}`;
}

export function stateWords(state: JobState, mine: 'customer' | 'worker'): string {
  const customer = mine === 'customer';
  switch (state) {
    case 'draft':
      return 'Not posted';
    case 'held':
      return 'Being checked';
    case 'open':
      return 'Waiting for offers';
    case 'booked':
      return 'Booked';
    case 'en_route':
      return customer ? 'On the way' : 'You’re on the way';
    case 'in_progress':
      return 'Being done now';
    case 'submitted':
      return customer ? 'Done. Please check it' : 'Waiting for approval';
    case 'disputed':
      return 'Being sorted out';
    case 'completed':
      return 'Finished';
    case 'cancelled':
      return 'Cancelled';
    case 'expired':
      return 'Nobody took it in time';
  }
}
export const cancelReasons = {
  changed_mind: 'Changed my mind',
  schedule: 'The time doesn’t work',
  price: 'The price',
  found_someone: 'Found someone else',
  unwell: 'I’m unwell',
  safety: 'I don’t feel safe',
  no_show: 'They didn’t show up',
  other: 'Something else',
} as const;
const reasonWords: Record<string, string> = {
  ...cancelReasons,
  stalled: 'It was never started',
  weather: 'The forecast changed',
};
const happened: Record<string, string> = {
  publish: 'Posted',
  hold: 'Sent to be checked',
  release_hold: 'Checked and posted',
  reject_hold: 'Turned down after a check',
  withdraw_held: 'Taken down',
  book_direct: 'Booked',
  accept_offer: 'Offer accepted',
  take_open: 'Taken',
  withdraw: 'Taken down',
  expire: 'Ran out of time',
  head_out: 'On the way',
  start_booked: 'Started',
  start_arrived: 'Started',
  reopen_booked: 'Worker dropped out. Posted again',
  reopen_en_route: 'Worker dropped out. Posted again',
  cancel_booked: 'Cancelled',
  cancel_en_route: 'Cancelled',
  submit: 'Marked as done',
  request_fix: 'Asked for a fix',
  approve: 'Approved',
  auto_release: 'Approved automatically',
  dispute_in_progress: 'Problem reported',
  dispute_submitted: 'Problem reported',
  dispute_completed: 'Problem reported',
  resolve_complete: 'Sorted out and finished',
  resolve_cancel: 'Sorted out and cancelled',
};
/** What happened, and why if someone said. The clock ending something reads differently from a person doing it. */
export function eventWords(e: { action: string; actor: string; reason: string | null }) {
  const what =
    e.actor === 'system' && e.action === 'reject_hold'
      ? 'Its time passed before we finished checking it'
      : e.actor === 'system' && e.action === 'dispute_in_progress'
        ? 'Nobody marked it done, so we’re checking'
        : (happened[e.action] ?? 'Updated');
  return { what, why: (e.reason && reasonWords[e.reason]) ?? null };
}

const tradeNames: Record<string, string> = {
  hvac: 'HVAC',
  appliance_gas: 'Gas appliances',
};
/** A license family, such as general_contracting, in words. */
export const tradeWords = (trade: string) =>
  tradeNames[trade] ?? (trade.charAt(0).toUpperCase() + trade.slice(1)).replaceAll('_', ' ');

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Every day, Monday to Friday, or the days by name, Monday first. */
export function workDays(weekdays: number[]): string {
  const on = [1, 2, 3, 4, 5, 6, 0].filter((d) => weekdays.includes(d));
  if (on.length === 7) return 'Every day';
  if (on.join() === '1,2,3,4,5') return 'Monday to Friday';
  return on.map((d) => days[d]).join(', ');
}

/** What people charge for this one service, as a range and a middle. Null until at least two do. */
export function goingRate(
  workers: { pricing: string | null; rate_cents: number | null }[],
  pricing: string,
) {
  const rates = workers
    .flatMap((w) => (w.pricing === pricing && w.rate_cents !== null ? [w.rate_cents] : []))
    .sort((a, b) => a - b);
  const [low, high] = [rates[0], rates.at(-1)];
  if (rates.length < 2 || low === undefined || high === undefined) return null;
  return { low, high, middle: rates[Math.floor(rates.length / 2)] ?? low };
}

/** An answer in words, next to the question it belongs to. */
export function answered(
  questions: Question[],
  answers: Record<string, string | string[] | number | boolean>,
): { ask: string; said: string }[] {
  return questions.flatMap((q) => {
    const answer = answers[q.id];
    if (answer === undefined || (Array.isArray(answer) && answer.length === 0)) return [];
    const said =
      typeof answer === 'boolean'
        ? answer
          ? 'Yes'
          : 'No'
        : Array.isArray(answer)
          ? answer.join(', ')
          : q.type === 'number'
            ? `${answer} ${q.unit}`
            : String(answer);
    return [{ ask: q.ask, said }];
  });
}
