import { ask, rows } from './ask';
import { backend } from './backend';
import { useGate } from './gate';
import type { Settings } from './catalog';
import { useLoad } from './load';
import { moment } from './time';
import { usd } from './words';

/** One line of what a job costs. A customer sees their price, a worker what they keep. */
export interface Part {
  part_id: string | null;
  kind: 'whole' | 'stage' | 'extra' | 'tip' | 'fee';
  title: string;
  cents: number;
  starts_at: string | null;
  part_state: 'planned' | 'submitted' | 'fixing' | 'approved' | 'cancelled' | null;
  /** Only for the customer. */
  payment_id: string | null;
  pays: 'later' | 'checking' | 'stuck' | 'ready' | 'problem' | 'paid' | 'cancelled';
  problem: 'declined' | 'funds' | 'expired' | 'authenticate' | 'no_card' | 'card_gone' | null;
  refunded_cents: number;
  /** Sent back, but it did not arrive. We still owe it. */
  unsent_cents: number;
  /** Only for the worker. */
  worker_cents: number | null;
  /** Our share, set when the job was booked. */
  commission_bps: number | null;
  worker_state:
    | 'none'
    | 'sent'
    | 'on_hold'
    | 'new_worker'
    | 'needs_account'
    | 'account_changed'
    | 'sending'
    | null;
}
export interface Extra {
  id: string;
  title: string;
  reason: string;
  cents: number;
  state: 'asked' | 'approved' | 'declined' | 'withdrawn' | 'lapsed';
}

const order = ['whole', 'stage', 'extra', 'tip', 'fee'];
export const loadMoney = async (job: string) =>
  ((await ask('job_money', { job })) as Part[]).sort(
    (a, b) =>
      order.indexOf(a.kind) - order.indexOf(b.kind) ||
      (a.starts_at ?? '').localeCompare(b.starts_at ?? ''),
  );
export const loadExtras = async (job: string) =>
  (await rows(
    backend
      .from('change_orders')
      .select('id, title, reason, cents, state')
      .eq('job_id', job)
      .order('asked_at'),
  )) as Extra[];

export interface Card {
  id: string;
  brand: string;
  last4: string;
  exp_month: number;
  exp_year: number;
  wallet: string | null;
  chosen: boolean;
}
export function useCards() {
  const { me } = useGate();
  return useLoad<Card[]>(me && `cards:${me}`, () =>
    rows(
      backend
        .from('cards')
        .select('id, brand, last4, exp_month, exp_year, wallet, chosen')
        .is('removed_at', null)
        .order('added_at', { ascending: false }),
    ),
  );
}
const brands: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  discover: 'Discover',
  diners: 'Diners Club',
  jcb: 'JCB',
  unionpay: 'UnionPay',
};
/** Visa ending in 4242, or Apple Pay, Visa ending in 4242. */
export function cardWords(card: Pick<Card, 'brand' | 'last4' | 'wallet'>): string {
  const wallet =
    card.wallet === 'apple_pay'
      ? 'Apple Pay, '
      : card.wallet === 'google_pay'
        ? 'Google Pay, '
        : '';
  return `${wallet}${brands[card.brand] ?? 'Card'} ending in ${card.last4}`;
}

export const problemWords: Record<NonNullable<Part['problem']>, string> = {
  declined: 'Your bank turned the card down.',
  funds: 'The card doesn’t have enough on it.',
  expired: 'The card has expired.',
  authenticate: 'Your bank wants you to confirm it’s you.',
  no_card: 'There’s no card to charge.',
  card_gone: 'We can’t use that card anymore. Add it again, or use another.',
};

/** What a customer is told about one line. */
export function paysWords(part: Part, zone: string): string {
  if (part.pays === 'paid') return 'Paid';
  if (part.pays === 'ready') return 'Held on your card';
  if (part.pays === 'checking') return 'Checking your card';
  if (part.pays === 'stuck') return 'Our payment service is having trouble. We’re on it';
  if (part.pays === 'problem') return 'Didn’t go through';
  if (part.pays === 'cancelled') return 'Not charged';
  return part.kind === 'stage' && part.starts_at
    ? `Held shortly before ${moment(part.starts_at, zone)}`
    : 'Held shortly before the start';
}
/** What a worker is told about one line. */
export function earnsWords(part: Part): string {
  switch (part.worker_state) {
    case 'sent':
      return 'Sent to you';
    case 'on_hold':
      return 'On hold until the problem is settled';
    case 'new_worker':
      return 'Yours. New workers wait a few days for their first payments';
    case 'needs_account':
      return 'Yours. Tell us where to send it';
    case 'account_changed':
      return 'Yours. On hold because your bank details changed';
    case 'sending':
      return 'On its way to you';
    default:
      return part.pays === 'ready'
        ? 'The customer’s card is ready'
        : part.pays === 'paid'
          ? 'Paid. Yours once they approve'
          : part.pays === 'problem'
            ? 'The customer’s card needs fixing. We’ve told them'
            : part.pays === 'stuck'
              ? 'Our payment service is having trouble. We’re on it'
              : part.pays === 'checking'
                ? 'Checking the customer’s card'
                : 'The customer’s card is checked closer to the start';
  }
}

/** What cancelling costs, from the settings. Null while they load. */
export function cancelWords(settings: Settings | undefined, start: string | null, zone: string) {
  if (!settings) return null;
  const {
    late_cancel_fee_bps: late,
    no_show_fee_bps: missed,
    cancel_fee_max_cents: most,
  } = settings;
  const share = (bps: number) => `${bps / 100}% of the price, up to ${usd(most)}`;
  const nobody =
    missed && most ? ` If you’re not there when they come, it costs ${share(missed)}.` : '';
  if (!late || !most) return `You can cancel for free until the work starts.${nobody}`;
  if (!start) return `Cancelling late can cost up to ${usd(most)}.${nobody}`;
  const by = new Date(Date.parse(start) - settings.late_cancel_hours * 3_600_000);
  const cost = `${share(late)}, and goes to them`;
  return (
    (by.getTime() > Date.now()
      ? `You can cancel for free until ${moment(by, zone)}, or until they set out. After that it costs ${cost}.`
      : `Cancelling now costs ${cost}.`) + nobody
  );
}
/** The same amount the server would charge for cancelling right now. */
export function lateFee(
  settings: Settings,
  job: { state: string; starts_at: string | null; price_cents: number | null },
) {
  if (!job.starts_at || !job.price_cents) return 0;
  if (
    job.state !== 'en_route' &&
    Date.parse(job.starts_at) - settings.late_cancel_hours * 3_600_000 > Date.now()
  )
    return 0;
  return Math.min(
    Math.round((job.price_cents * settings.late_cancel_fee_bps) / 10_000),
    settings.cancel_fee_max_cents,
  );
}
export const total = (parts: Part[]) =>
  parts.filter((p) => p.pays !== 'cancelled').reduce((sum, p) => sum + p.cents, 0);
