import { needed } from '../config.ts';
import { isSigned } from '../signature.ts';
import type { IntentNow, MoneyOp, Notice, Outcome, Payments, Refusal } from './types.ts';

/** Every request names this version, so an upgrade in the dashboard changes nothing here. */
export const STRIPE_VERSION = '2026-12-16.endive';

type Env = Readonly<Record<string, string | undefined>>;
type Fields = Record<string, unknown>;
interface Answer {
  status: number;
  body: Fields;
}

/** The provider did not give a clear answer, so nobody knows whether it happened. */
class Unsure extends Error {}

/** Stripe's form encoding: nested names in brackets. */
export function form(fields: Fields, prefix = ''): URLSearchParams {
  const out = new URLSearchParams();
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    const full = prefix ? `${prefix}[${name}]` : name;
    if (typeof value === 'object') {
      for (const [k, v] of form(value as Fields, full)) out.append(k, v);
    } else {
      out.append(full, `${value as string | number | boolean}`);
    }
  }
  return out;
}

const text = (value: unknown) => (typeof value === 'string' ? value : null);
const part = (value: unknown) => (value && typeof value === 'object' ? (value as Fields) : {});
const list = (value: unknown) => (Array.isArray(value) ? (value as Fields[]) : []);
/** A field that is an ID, or the whole record when it was expanded. */
const idOf = (value: unknown) => text(value) ?? text(part(value)['id']);
const at = (seconds: unknown) => new Date(Number(seconds) * 1000).toISOString();

function why(error: Fields): Refusal {
  const code = text(error['decline_code']) ?? '';
  const kind = text(error['code']) ?? '';
  if (code === 'authentication_required' || kind === 'authentication_required')
    return 'authenticate';
  if (code === 'insufficient_funds') return 'funds';
  if (code === 'expired_card' || kind === 'expired_card') return 'expired';
  return 'declined';
}

export function stripe(env: Env, send: typeof fetch = fetch): Payments {
  const key = needed(env, 'STRIPE_SECRET_KEY');
  const secrets = needed(env, 'STRIPE_WEBHOOK_SECRETS').split(',');
  // Real cards need more than a pasted key: see docs/LAUNCH.md.
  if (/^(sk|rk)_live_/.test(key) && env['APP_ENV'] !== 'production') {
    throw new Error('A live Stripe key works only in production.');
  }

  async function ask(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    fields: Fields = {},
    options: { once?: string; account?: string } = {},
  ): Promise<Answer> {
    const v2 = path.startsWith('/v2/');
    const query =
      method === 'GET' && Object.keys(fields).length ? `?${form(fields).toString()}` : '';
    let response: Response;
    let body: Fields;
    try {
      response = await send(`https://api.stripe.com${path}${query}`, {
        method,
        headers: {
          authorization: `Bearer ${key}`,
          'stripe-version': STRIPE_VERSION,
          ...(options.once ? { 'idempotency-key': options.once } : {}),
          ...(options.account ? { 'stripe-account': options.account } : {}),
          ...(method === 'POST'
            ? { 'content-type': v2 ? 'application/json' : 'application/x-www-form-urlencoded' }
            : {}),
        },
        ...(method === 'POST' ? { body: v2 ? JSON.stringify(fields) : form(fields) } : {}),
        signal: AbortSignal.timeout(20_000),
      });
      body = (await response.json()) as Fields;
    } catch {
      throw new Unsure('Stripe did not answer');
    }
    // 409 is the same request still running. 401 and 403 are our own keys, which someone has to fix.
    if (response.status >= 500 || [401, 403, 409, 429].includes(response.status)) {
      throw new Unsure(`Stripe answered ${response.status}`);
    }
    return { status: response.status, body };
  }
  /** For reads and set-up steps, where anything but success is a fault. */
  async function get(...asked: Parameters<typeof ask>): Promise<Fields> {
    const { status, body } = await ask(...asked);
    if (status >= 400)
      throw new Error(`Stripe answered ${status} ${text(part(body['error'])['code']) ?? ''}`);
    return body;
  }

  const intentPath = (ref: string) => `/v1/payment_intents/${encodeURIComponent(ref)}`;
  const whole = { expand: ['latest_charge.balance_transaction'] };

  function readNow(intent: Fields): IntentNow {
    const charge = part(intent['latest_charge']);
    if (intent['status'] === 'requires_capture') {
      const before = part(part(charge['payment_method_details'])['card'])['capture_before'];
      return {
        state: 'authorized',
        cents: Number(intent['amount']),
        ...(before ? { capture_before: at(before) } : {}),
      };
    }
    if (intent['status'] === 'succeeded') {
      const line = part(charge['balance_transaction']);
      const [ref, entry] = [idOf(charge), idOf(line)];
      // The balance line can lag behind the capture.
      if (!ref || !entry) return { state: 'other' };
      return { state: 'captured', charge: ref, cost: Number(line['fee'] ?? 0), entry };
    }
    return { state: intent['status'] === 'canceled' ? 'cancelled' : 'other' };
  }
  function held(intent: Fields): Outcome {
    const now = readNow(intent);
    const ref = idOf(intent) ?? '';
    if (now.state === 'authorized') {
      if (!now.capture_before) return { again: 'Stripe gave no capture deadline' };
      return { done: { intent: ref, capture_before: now.capture_before } };
    }
    const error = part(intent['last_payment_error']);
    return {
      refused: intent['status'] === 'requires_action' ? 'authenticate' : why(error),
      intent: ref,
    };
  }
  function captured(intent: Fields): Outcome {
    const now = readNow(intent);
    if (now.state === 'captured' && now.charge && now.entry) {
      return { done: { charge: now.charge, cost: now.cost ?? 0, entry: now.entry } };
    }
    return now.state === 'cancelled'
      ? { refused: 'gone' }
      : { again: 'Stripe has not finished the capture' };
  }
  const code = (answer: Answer) => text(part(answer.body['error'])['code']) ?? `${answer.status}`;
  /** Ours carry the ID of what we asked for, so a request nobody answered can be found again. */
  const ours = (records: unknown, op: MoneyOp) =>
    list(records).find((record) => part(record['metadata'])['op'] === op.id);

  async function perform(op: MoneyOp): Promise<Outcome> {
    const once = { once: op.id };
    const ref = op.ref ?? '';
    const metadata = { op: op.id };
    switch (op.kind) {
      case 'authorize': {
        if (op.again) {
          const recent = await get('GET', '/v1/payment_intents', {
            customer: op.customer,
            limit: 100,
            expand: ['data.latest_charge'],
          });
          const found = ours(recent['data'], op);
          if (found) return held(found);
        }
        const answer = await ask(
          'POST',
          '/v1/payment_intents',
          {
            amount: op.cents,
            currency: 'usd',
            customer: op.customer,
            payment_method: op.method,
            payment_method_types: ['card'],
            capture_method: 'manual',
            confirm: true,
            off_session: true,
            transfer_group: op.group,
            metadata,
            expand: ['latest_charge'],
          },
          once,
        );
        if (answer.status < 400) return held(answer.body);
        const error = part(answer.body['error']);
        // The card itself is no longer there, which only the customer can put right.
        if (answer.status !== 402 && error['param'] === 'payment_method') {
          return { refused: 'card_gone' };
        }
        if (answer.status !== 402) return { again: `Stripe refused the request: ${code(answer)}` };
        const intent = idOf(error['payment_intent']);
        return { refused: why(error), ...(intent ? { intent } : {}) };
      }
      case 'capture': {
        if (!op.again) {
          const answer = await ask(
            'POST',
            `${intentPath(ref)}/capture`,
            { amount_to_capture: op.cents, ...whole },
            once,
          );
          if (answer.status < 400) return captured(answer.body);
        }
        const now = await get('GET', intentPath(ref), whole);
        if (now['status'] !== 'requires_capture' || !op.again) return captured(now);
        const answer = await ask(
          'POST',
          `${intentPath(ref)}/capture`,
          { amount_to_capture: op.cents, ...whole },
          once,
        );
        return answer.status < 400
          ? captured(answer.body)
          : { again: `Stripe refused the capture: ${code(answer)}` };
      }
      case 'void': {
        const answer = await ask('POST', `${intentPath(ref)}/cancel`, {}, once);
        if (answer.status < 400) return { done: {} };
        const now = await get('GET', intentPath(ref));
        return now['status'] === 'canceled'
          ? { done: {} }
          : { again: `Could not release: ${code(answer)}` };
      }
      case 'transfer': {
        let sent: Fields | undefined;
        if (op.again) {
          sent = ours(
            (await get('GET', '/v1/transfers', { transfer_group: op.group, limit: 100 }))['data'],
            op,
          );
        }
        if (!sent) {
          const answer = await ask(
            'POST',
            '/v1/transfers',
            {
              amount: op.cents,
              currency: 'usd',
              destination: op.account,
              source_transaction: ref,
              transfer_group: op.group,
              metadata,
            },
            once,
          );
          if (answer.status >= 400) {
            const problem = code(answer);
            return [
              'insufficient_capabilities_for_transfer',
              'account_invalid',
              'account_closed',
            ].includes(problem)
              ? { refused: problem }
              : { again: `Stripe refused the transfer: ${problem}` };
          }
          sent = answer.body;
        }
        return {
          done: { transfer: idOf(sent) ?? '', entry: idOf(sent['balance_transaction']) ?? '' },
        };
      }
      case 'reverse': {
        const path = `/v1/transfers/${encodeURIComponent(ref)}/reversals`;
        let back: Fields | undefined;
        if (op.again) back = ours((await get('GET', path, { limit: 100 }))['data'], op);
        if (!back) {
          const answer = await ask('POST', path, { amount: op.cents, metadata }, once);
          if (answer.status >= 400) {
            const problem = code(answer);
            return ['balance_insufficient', 'insufficient_funds'].includes(problem)
              ? { refused: problem }
              : { again: `Stripe refused the reversal: ${problem}` };
          }
          back = answer.body;
        }
        return {
          done: { reversal: idOf(back) ?? '', entry: idOf(back['balance_transaction']) ?? '' },
        };
      }
      case 'refund': {
        let back: Fields | undefined;
        if (op.again)
          back = ours((await get('GET', '/v1/refunds', { charge: ref, limit: 100 }))['data'], op);
        if (!back) {
          const answer = await ask(
            'POST',
            '/v1/refunds',
            { charge: ref, amount: op.cents, metadata },
            once,
          );
          if (answer.status >= 400) {
            const problem = code(answer);
            return ['charge_already_refunded', 'charge_disputed'].includes(problem)
              ? { refused: problem }
              : { again: `Stripe refused the refund: ${problem}` };
          }
          back = answer.body;
        }
        if (back['status'] === 'failed' || back['status'] === 'canceled')
          return { refused: 'refund_failed' };
        return {
          done: { refund: idOf(back) ?? '', entry: idOf(back['balance_transaction']) ?? '' },
        };
      }
      case 'forget_card':
        // An error here means it was already gone.
        await ask('POST', `/v1/payment_methods/${encodeURIComponent(ref)}/detach`, {}, once);
        return { done: {} };
      case 'pause_payouts':
      case 'resume_payouts': {
        const interval = op.kind === 'pause_payouts' ? 'manual' : 'daily';
        const answer = await ask(
          'POST',
          '/v1/balance_settings',
          { payments: { payouts: { schedule: { interval } } } },
          { ...once, account: ref },
        );
        return answer.status < 400
          ? { done: {} }
          : { again: `Stripe refused the payout schedule: ${code(answer)}` };
      }
    }
  }

  const readIntent = async (ref: string) => readNow(await get('GET', intentPath(ref), whole));

  const readPayoutAccount: Payments['readPayoutAccount'] = async (ref) => {
    const path = encodeURIComponent(ref);
    const [account, banks] = await Promise.all([
      get('GET', `/v2/core/accounts/${path}`, { include: ['configuration.recipient'] }),
      get('GET', `/v1/accounts/${path}/external_accounts`, { limit: 10 }),
    ]);
    const recipient = part(part(account['configuration'])['recipient']);
    const capability = part(
      part(part(recipient['capabilities'])['stripe_balance'])['stripe_transfers'],
    );
    const all = list(banks['data']);
    const bank = all.find((b) => b['default_for_currency'] === true) ?? all[0];
    return {
      ref,
      ready: capability['status'] === 'active' && Boolean(bank),
      needs_more: capability['status'] !== 'active' || !bank,
      bank_last4: text(bank?.['last4']),
      bank_key: text(bank?.['fingerprint']) ?? idOf(bank),
    };
  };

  return {
    fake: false,
    async perform(op) {
      try {
        return await perform(op);
      } catch (error) {
        return { again: error instanceof Error ? error.message : 'Unknown problem' };
      }
    },

    async createCustomer(member) {
      const made = await get(
        'POST',
        '/v1/customers',
        { metadata: { member } },
        { once: `customer:${member}` },
      );
      return idOf(made) ?? '';
    },
    async eraseCustomer(customer) {
      const { status } = await ask('DELETE', `/v1/customers/${encodeURIComponent(customer)}`);
      // 404 means an earlier try worked.
      if (status >= 400 && status !== 404) throw new Error(`Stripe answered ${status}`);
    },
    async startCard(customer) {
      const setup = await get('POST', '/v1/setup_intents', {
        customer,
        usage: 'off_session',
        payment_method_types: ['card'],
      });
      // The Payment Sheet works only with Customer objects: see D-006.
      const session = await get('POST', '/v1/customer_sessions', {
        customer,
        components: {
          mobile_payment_element: { enabled: true, features: { payment_method_save: 'enabled' } },
        },
      });
      return {
        setup: idOf(setup) ?? '',
        secret: text(setup['client_secret']) ?? '',
        session: text(session['client_secret']) ?? '',
      };
    },
    async finishCard(ref, customer) {
      const setup = await get('GET', `/v1/setup_intents/${encodeURIComponent(ref)}`, {
        expand: ['payment_method'],
      });
      if (idOf(setup['customer']) !== customer || setup['status'] !== 'succeeded') return null;
      const method = part(setup['payment_method']);
      const card = part(method['card']);
      const wallet = text(part(card['wallet'])['type']);
      if (!idOf(method) || !text(card['last4'])) return null;
      return {
        method: idOf(method) ?? '',
        fingerprint: text(card['fingerprint']) ?? idOf(method) ?? '',
        brand: text(card['brand']) ?? 'unknown',
        last4: text(card['last4']) ?? '',
        exp_month: Number(card['exp_month']),
        exp_year: Number(card['exp_year']),
        wallet: wallet === 'apple_pay' || wallet === 'google_pay' ? wallet : null,
      };
    },
    async startConfirm(ref) {
      const intent = await get('GET', intentPath(ref));
      return {
        secret: text(intent['client_secret']) ?? '',
        method:
          idOf(part(intent['last_payment_error'])['payment_method']) ??
          idOf(intent['payment_method']),
      };
    },
    finishConfirm: readIntent,

    async createPayoutAccount(member, email) {
      const made = await get(
        'POST',
        '/v2/core/accounts',
        {
          contact_email: email,
          identity: { country: 'US', entity_type: 'individual' },
          configuration: {
            recipient: {
              capabilities: { stripe_balance: { stripe_transfers: { requested: true } } },
            },
          },
          defaults: {
            responsibilities: { fees_collector: 'application', losses_collector: 'application' },
          },
          dashboard: 'express',
          metadata: { member },
        },
        { once: `account:${member}` },
      );
      return idOf(made) ?? '';
    },
    async payoutLink(account, back) {
      // Someone who is already set up comes back to change their details.
      const type = (await readPayoutAccount(account)).ready
        ? 'account_update'
        : 'account_onboarding';
      const link = await get('POST', '/v2/core/account_links', {
        account,
        use_case: { type, [type]: { refresh_url: back, return_url: back } },
      });
      return text(link['url']);
    },
    readPayoutAccount,

    async verify(body, headers) {
      const header = headers.get('stripe-signature');
      const good = await Promise.all(
        secrets.map((secret) => isSigned(body, header, secret.trim())),
      );
      if (!good.includes(true)) return null;
      return readNotice(JSON.parse(body) as Fields);
    },
    readIntent,
    async readDispute(ref) {
      const dispute = await get('GET', `/v1/disputes/${encodeURIComponent(ref)}`);
      const lines = list(dispute['balance_transactions']);
      const taken = lines.find((line) => Number(line['amount']) < 0);
      // An early warning moves no money, and may never.
      if (!taken) return null;
      const returned = lines.find((line) => Number(line['amount']) > 0);
      const status = dispute['status'];
      return {
        charge: idOf(dispute['charge']) ?? '',
        cents: -Number(taken['amount']),
        cost: Number(taken['fee'] ?? 0),
        state: status === 'lost' ? 'lost' : status === 'won' && returned ? 'won' : 'open',
        taken: idOf(taken) ?? '',
        returned: idOf(returned),
      };
    },
    async readPayout(account, ref) {
      const payout = await get('GET', `/v1/payouts/${encodeURIComponent(ref)}`, {}, { account });
      const status = payout['status'];
      return {
        cents: Number(payout['amount']),
        state:
          status === 'paid'
            ? 'paid'
            : status === 'failed' || status === 'canceled'
              ? 'failed'
              : 'on_the_way',
        arrives_on: at(payout['arrival_date']).slice(0, 10),
      };
    },
    async readFailedRefund(ref) {
      const refund = await get('GET', `/v1/refunds/${encodeURIComponent(ref)}`);
      return refund['status'] === 'failed' ? idOf(refund['failure_balance_transaction']) : null;
    },
    async history(from, to) {
      const lines: Fields[] = [];
      let after: string | null = null;
      for (;;) {
        const page = await get('GET', '/v1/balance_transactions', {
          created: { gte: Math.floor(from.getTime() / 1000), lt: Math.floor(to.getTime() / 1000) },
          limit: 100,
          starting_after: after,
        });
        const found = list(page['data']);
        lines.push(...found);
        after = idOf(found.at(-1));
        if (page['has_more'] !== true || !after) break;
      }
      return lines.map((line) => {
        const type = text(line['type']) ?? '';
        return {
          ref: idOf(line) ?? '',
          kind: type.startsWith('payout')
            ? 'payout'
            : /_fee$|^stripe_fx|^network_cost/.test(type)
              ? 'provider_charge'
              : type,
          cents: Number(line['net']),
          at: at(line['created']),
        };
      });
    },
  };
}

/** Both of Stripe's forms: v1 events carry the record, v2 events only name it. */
export function readNotice(event: Fields): Notice | null {
  const [id, type] = [text(event['id']), text(event['type'])];
  if (!id || !type) return null;
  const data = part(event['data']);
  // Messages about someone on an account, or a link to it, name the account in their data.
  const ref =
    (type.startsWith('v2.core.account') ? text(data['account_id']) : null) ??
    idOf(data['object']) ??
    idOf(event['related_object']) ??
    '';
  const about = /^payment_intent\./.test(type)
    ? 'intent'
    : /^charge\.dispute\./.test(type)
      ? 'dispute'
      : /^payout\./.test(type)
        ? 'payout'
        : /^v2\.core\.account|^account\./.test(type)
          ? 'account'
          : /^refund\./.test(type)
            ? 'refund'
            : null;
  const account = text(event['account']);
  if (about === 'account' && !(account ?? ref).startsWith('acct_')) {
    return { id, type, about: null, ref, account };
  }
  // An event about a bank account names the bank account. We need the account it belongs to.
  return {
    id,
    type,
    about: ref || account ? about : null,
    ref: about === 'account' ? (account ?? ref) : ref,
    account,
  };
}
