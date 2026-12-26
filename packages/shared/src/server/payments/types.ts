/** What the database asks the payment provider for. See private.money_ops. */
export interface MoneyOp {
  id: string;
  kind:
    | 'authorize'
    | 'capture'
    | 'void'
    | 'transfer'
    | 'reverse'
    | 'refund'
    | 'forget_card'
    | 'pause_payouts'
    | 'resume_payouts';
  /** True when an earlier try may have worked without us hearing back. Look before doing it again. */
  again: boolean;
  cents: number | null;
  ref: string | null;
  payment: string | null;
  group: string | null;
  customer: string | null;
  method: string | null;
  account: string | null;
}

export type Refusal = 'declined' | 'funds' | 'expired' | 'authenticate' | 'gone' | (string & {});

/** `again` means nobody knows whether it worked, so it is looked up before another try. */
export type Outcome =
  | {
      done: {
        intent?: string;
        capture_before?: string;
        charge?: string;
        cost?: number;
        /** The provider's balance line, for the daily check against the ledger. */
        entry?: string;
        transfer?: string;
        reversal?: string;
        refund?: string;
      };
    }
  | { refused: Refusal; intent?: string }
  | { again: string };

export interface IntentNow {
  state: 'authorized' | 'captured' | 'cancelled' | 'other';
  cents?: number;
  capture_before?: string;
  charge?: string;
  cost?: number;
  entry?: string;
}
export interface Card {
  method: string;
  fingerprint: string;
  brand: string;
  last4: string;
  exp_month: number;
  exp_year: number;
  wallet: 'apple_pay' | 'google_pay' | null;
}
export interface PayoutAccount {
  ref: string;
  ready: boolean;
  needs_more: boolean;
  bank_last4: string | null;
  bank_key: string | null;
}
export interface BankDispute {
  charge: string;
  cents: number;
  cost: number;
  state: 'open' | 'won' | 'lost';
  taken: string;
  returned: string | null;
}
export interface BankPayout {
  cents: number;
  state: 'on_the_way' | 'paid' | 'failed';
  arrives_on: string;
}
/** A line in the provider's balance history. Cents are what the balance changed by. */
export interface BalanceLine {
  ref: string;
  kind: string;
  cents: number;
  at: string;
}
/** What a webhook is about. Its contents are never trusted: the record is read again. */
export interface Notice {
  id: string;
  type: string;
  about: 'intent' | 'dispute' | 'payout' | 'account' | 'refund' | null;
  ref: string;
  account: string | null;
}

export interface Payments {
  /** True when no real money is involved. */
  fake: boolean;
  perform(op: MoneyOp): Promise<Outcome>;

  createCustomer(member: string): Promise<string>;
  /** Removes the customer and every saved card. For a member who deleted their account. */
  eraseCustomer(customer: string): Promise<void>;
  startCard(customer: string): Promise<{ setup: string; secret: string; session: string }>;
  /** Null when the card was not saved, or belongs to someone else. `test` picks a fake card. */
  finishCard(setup: string, customer: string, test?: string): Promise<Card | null>;
  /** What the phone needs to let the customer confirm a payment with their bank. */
  startConfirm(intent: string): Promise<{ secret: string; method: string | null }>;
  finishConfirm(intent: string): Promise<IntentNow>;

  createPayoutAccount(member: string, email: string): Promise<string>;
  /** Null when there is nothing to open. */
  payoutLink(account: string, back: string): Promise<string | null>;
  readPayoutAccount(account: string): Promise<PayoutAccount>;

  /** Null when the signature is wrong or the message is too old. */
  verify(body: string, headers: Headers): Promise<Notice | null>;
  readIntent(intent: string): Promise<IntentNow>;
  readDispute(dispute: string): Promise<BankDispute | null>;
  readPayout(account: string, payout: string): Promise<BankPayout | null>;
  /** The balance line of a refund that came back, or null if it did not. */
  readFailedRefund(refund: string): Promise<string | null>;
  history(from: Date, to: Date): Promise<BalanceLine[]>;
}
