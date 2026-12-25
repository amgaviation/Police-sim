import { isSigned } from '../signature.ts';
import { readNotice } from './stripe.ts';
import type { IntentNow, MoneyOp, Outcome, Payments } from './types.ts';

/** Where the stand-in keeps what a real provider would remember. */
export interface FakeStore {
  put(id: string, kind: string, data: Record<string, unknown>): Promise<void>;
  list(kind: string, id?: string, since?: Date): Promise<Record<string, unknown>[]>;
}

/** Not a secret: it only signs messages between a computer and itself. */
export const FAKE_WEBHOOK_KEY = 'local-messages-only';

/** Cards that behave the way a tester needs. The app offers them only when payments are fake. */
export const FAKE_CARDS = {
  works: { brand: 'visa', last4: '4242' },
  other: { brand: 'mastercard', last4: '4444' },
  declined: { brand: 'visa', last4: '0341' },
  funds: { brand: 'visa', last4: '9995' },
  authenticate: { brand: 'visa', last4: '3184' },
} as const;
export type FakeCard = keyof typeof FAKE_CARDS;

const hour = 3_600_000;
interface Intent {
  cents: number;
  state: 'authorized' | 'captured' | 'cancelled' | 'failed';
  problem?: string;
  capture_before?: string;
  taken?: number;
}

/** Stands in for Stripe on this computer: same steps, same failures, no money. */
export function fakePayments(store: FakeStore): Payments {
  async function find<T>(
    kind: string,
    id: string,
  ): Promise<(T & { id: string; at: string }) | undefined> {
    return (await store.list(kind, id))[0] as (T & { id: string; at: string }) | undefined;
  }
  const intentOf = async (ref: string) => {
    const intent = await find<Intent>('intent', ref);
    if (!intent) throw new Error(`No fake payment ${ref}`);
    return intent;
  };
  const save = (id: string, { cents, state, problem, capture_before, taken }: Intent) =>
    store.put(id, 'intent', { cents, state, problem, capture_before, taken });
  const line = async (entry: string, kind: string, cents: number) => {
    await store.put(entry, 'balance', { kind, cents });
    return entry;
  };
  /** Close to what a card costs to take. */
  const cost = (cents: number) => Math.round(cents * 0.029) + 30;

  const now = (ref: string, intent: Intent): IntentNow => {
    const charge = ref.replace('fake_pi_', 'fake_ch_');
    switch (intent.state) {
      case 'authorized':
        return {
          state: 'authorized',
          cents: intent.cents,
          capture_before: intent.capture_before ?? '',
        };
      case 'captured':
        return {
          state: 'captured',
          charge,
          cost: cost(intent.taken ?? 0),
          entry: `${charge}_line`,
        };
      case 'cancelled':
        return { state: 'cancelled' };
      case 'failed':
        return { state: 'other' };
    }
  };

  async function perform(op: MoneyOp): Promise<Outcome> {
    const ref = op.ref ?? '';
    const cents = op.cents ?? 0;
    switch (op.kind) {
      case 'authorize': {
        const intent = `fake_pi_${op.id}`;
        let made = await find<Intent>('intent', intent);
        if (!made) {
          const problem = op.method?.split('_').at(-1) ?? '';
          const refused = ['declined', 'funds', 'authenticate'].includes(problem);
          await save(intent, {
            cents,
            state: refused ? 'failed' : 'authorized',
            ...(refused
              ? { problem }
              : { capture_before: new Date(Date.now() + 114 * hour).toISOString() }),
          });
          made = await intentOf(intent);
        }
        return made.state === 'failed'
          ? { refused: made.problem ?? 'declined', intent }
          : { done: { intent, capture_before: made.capture_before ?? '' } };
      }
      case 'capture': {
        const intent = await intentOf(ref);
        if (intent.state === 'cancelled' || Date.parse(intent.capture_before ?? '') < Date.now()) {
          return { refused: 'gone' };
        }
        if (cents > intent.cents) return { again: 'More than was held' };
        const charged = { ...intent, state: 'captured' as const, taken: intent.taken ?? cents };
        await save(ref, charged);
        const { charge = '', cost: fee = 0, entry = '' } = now(ref, charged);
        await line(entry, 'charge', charged.taken - fee);
        return { done: { charge, cost: fee, entry } };
      }
      case 'void': {
        const intent = await intentOf(ref);
        if (intent.state === 'captured') return { again: 'Already captured' };
        await save(ref, { ...intent, state: 'cancelled' });
        return { done: {} };
      }
      case 'transfer': {
        const transfer = `fake_tr_${op.id}`;
        await store.put(transfer, 'transfer', { cents, account: op.account });
        return { done: { transfer, entry: await line(`${transfer}_line`, 'transfer', -cents) } };
      }
      case 'reverse': {
        const sent = await find<{ account: string }>('transfer', ref);
        const account = await find<{ spent?: boolean }>('account', sent?.account ?? '');
        if (account?.spent) return { refused: 'balance_insufficient' };
        const reversal = `fake_trr_${op.id}`;
        return { done: { reversal, entry: await line(`${reversal}_line`, 'transfer', cents) } };
      }
      case 'refund': {
        const refund = `fake_re_${op.id}`;
        return { done: { refund, entry: await line(`${refund}_line`, 'refund', -cents) } };
      }
      case 'forget_card':
        return { done: {} };
      case 'pause_payouts':
      case 'resume_payouts':
        await store.put(`fake_payouts_${ref}`, 'payout_schedule', {
          paused: op.kind === 'pause_payouts',
        });
        return { done: {} };
    }
  }

  const readPayoutAccount: Payments['readPayoutAccount'] = async (ref) => {
    const account = await find<{ bank?: string }>('account', ref);
    const bank = account?.bank ?? null;
    return {
      ref,
      ready: bank !== null,
      needs_more: bank === null,
      bank_last4: bank,
      bank_key: bank,
    };
  };
  const readIntent = async (ref: string) => now(ref, await intentOf(ref));

  return {
    fake: true,
    async perform(op) {
      try {
        return await perform(op);
      } catch (error) {
        return { again: error instanceof Error ? error.message : 'Unknown problem' };
      }
    },
    createCustomer: (member) => Promise.resolve(`fake_cus_${member}`),
    eraseCustomer: () => Promise.resolve(),
    startCard: (customer) =>
      Promise.resolve({
        setup: `fake_seti_${customer}_${crypto.randomUUID()}`,
        secret: '',
        session: '',
      }),
    finishCard(setup, customer, test = 'works') {
      const card = Object.hasOwn(FAKE_CARDS, test) ? FAKE_CARDS[test as FakeCard] : null;
      if (!card || !setup.startsWith(`fake_seti_${customer}_`)) return Promise.resolve(null);
      return Promise.resolve({
        method: `fake_pm_${crypto.randomUUID()}_${test}`,
        // One per member, so two testers on one computer do not look like one person.
        fingerprint: `${customer}_${test}`,
        ...card,
        exp_month: 12,
        exp_year: new Date().getFullYear() + 3,
        wallet: null,
      });
    },
    startConfirm: () => Promise.resolve({ secret: '', method: null }),
    async finishConfirm(ref) {
      const intent = await intentOf(ref);
      if (intent.state === 'failed' && intent.problem === 'authenticate') {
        await save(ref, {
          cents: intent.cents,
          state: 'authorized',
          capture_before: new Date(Date.now() + 114 * hour).toISOString(),
        });
      }
      return readIntent(ref);
    },
    async createPayoutAccount(member) {
      const ref = `fake_acct_${member}`;
      await store.put(ref, 'account', {});
      return ref;
    },
    /** There is no form to fill in, so each visit simply adds a bank account. */
    async payoutLink(ref) {
      const account = await find<{ bank?: string }>('account', ref);
      await store.put(ref, 'account', { bank: account?.bank === '6789' ? '4321' : '6789' });
      return null;
    },
    readPayoutAccount,
    async verify(body, headers) {
      if (!(await isSigned(body, headers.get('stripe-signature'), FAKE_WEBHOOK_KEY))) return null;
      return readNotice(JSON.parse(body) as Record<string, unknown>);
    },
    readIntent,
    async readDispute(ref) {
      const dispute = await find<{ charge: string; cents: number; state: 'open' | 'won' | 'lost' }>(
        'dispute',
        ref,
      );
      if (!dispute) return null;
      const taken = await line(`${ref}_taken`, 'adjustment', -dispute.cents - 1500);
      const returned =
        dispute.state === 'won' ? await line(`${ref}_returned`, 'adjustment', dispute.cents) : null;
      return {
        charge: dispute.charge,
        cents: dispute.cents,
        cost: 1500,
        state: dispute.state,
        taken,
        returned,
      };
    },
    async readPayout(_account, ref) {
      const payout = await find<{ cents: number; state: 'on_the_way' | 'paid' | 'failed' }>(
        'payout',
        ref,
      );
      return payout
        ? { cents: payout.cents, state: payout.state, arrives_on: payout.at.slice(0, 10) }
        : null;
    },
    async readFailedRefund(ref) {
      const back = await find<{ cents: number }>('failed_refund', ref);
      return back ? line(`${ref}_returned`, 'refund_failure', back.cents) : null;
    },
    async history(from, to) {
      const lines = await store.list('balance', undefined, from);
      return lines
        .map((l) => ({
          ref: String(l['id']),
          kind: String(l['kind']),
          cents: Number(l['cents']),
          at: String(l['at']),
        }))
        .filter((l) => Date.parse(l.at) < to.getTime());
    },
  };
}
