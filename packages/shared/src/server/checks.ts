import type { ProviderConfig } from '../providers.ts';
import { needed } from './config.ts';
import { FAKE_WEBHOOK_KEY, type FakeStore } from './payments/fake.ts';
import { form, STRIPE_VERSION } from './payments/stripe.ts';
import { hmac, isSigned, same } from './signature.ts';

export type CheckKind = 'identity' | 'background';
/** The words the database knows. See public.verifications. */
export type Problem =
  | 'document'
  | 'document_expired'
  | 'document_type'
  | 'selfie'
  | 'declined'
  | 'stopped'
  | 'unsure'
  | 'not_confirmed'
  | 'needs_you'
  | 'under_18'
  | 'review'
  | 'pre_adverse'
  | 'disputed'
  | 'adverse';
export interface CheckOutcome {
  state: 'pending' | 'passed' | 'review' | 'failed';
  problem?: Problem;
  adult?: boolean;
  /** Name and birthday. The database turns it into a key and forgets it. */
  person?: string;
  report?: string;
}
export interface Subject {
  id: string;
  email: string;
  /** Two letters. Where they work, which decides the laws a background check follows. */
  state: string | null;
}
export interface Checker {
  fake: boolean;
  /** Opens a visit to the provider's own pages. `url` is null for the stand-in. */
  start(
    who: Subject,
    back: string,
  ): Promise<{ ref: string; person: string | null; url: string | null }>;
  /** A fresh link to an open visit, or null when it is over. */
  resume(ref: string): Promise<string | null>;
  read(ref: string, report: string | null): Promise<CheckOutcome>;
  /** Null when the signature is wrong. `refs` are what the message may be about. */
  verify(
    body: string,
    headers: Headers,
  ): Promise<{ id: string; type: string; refs: string[] } | null>;
  erase(ref: string): Promise<void>;
}

type Env = Readonly<Record<string, string | undefined>>;
type Fields = Record<string, unknown>;
const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
const part = (value: unknown) => (value && typeof value === 'object' ? (value as Fields) : {});

export function isAdult(born: Fields, now = new Date()): boolean | undefined {
  const [year, month, day] = [born['year'], born['month'], born['day']].map(Number);
  if (!year || !month || !day) return undefined;
  // Their birthday in the last place it arrives, so nobody passes a day early.
  return now.getTime() >= Date.UTC(year + 18, month - 1, day, 12);
}

const reasons: Record<string, Problem> = {
  consent_declined: 'declined',
  under_supported_age: 'under_18',
  country_not_supported: 'document_type',
  document_type_not_supported: 'document_type',
  document_expired: 'document_expired',
};

export function stripeIdentity(env: Env, send: typeof fetch = fetch): Checker {
  // A restricted key: only it may read birthdays, and it can do nothing else.
  const key = needed(env, 'STRIPE_IDENTITY_KEY');
  const secrets = needed(env, 'STRIPE_IDENTITY_WEBHOOK_SECRETS').split(',');
  if (/^(sk|rk)_live_/.test(key) && env['APP_ENV'] !== 'production') {
    throw new Error('A live Stripe key works only in production.');
  }
  async function ask(method: 'GET' | 'POST', path: string, fields: Fields = {}, once?: string) {
    const query = method === 'GET' ? `?${form(fields).toString()}` : '';
    const response = await send(
      `https://api.stripe.com/v1/identity/verification_sessions${path}${query}`,
      {
        method,
        headers: {
          authorization: `Bearer ${key}`,
          'stripe-version': STRIPE_VERSION,
          ...(once ? { 'idempotency-key': once } : {}),
        },
        ...(method === 'POST' ? { body: form(fields) } : {}),
        signal: AbortSignal.timeout(20_000),
      },
    );
    const body = (await response.json()) as Fields;
    if (!response.ok) {
      throw new Error(
        `Stripe Identity answered ${response.status} ${text(part(body['error'])['code']) ?? ''}`,
      );
    }
    return body;
  }
  const at = (ref: string) => `/${encodeURIComponent(ref)}`;

  return {
    fake: false,
    async start(who, back) {
      const made = await ask(
        'POST',
        '',
        {
          type: 'document',
          client_reference_id: who.id,
          return_url: back,
          options: {
            document: {
              require_matching_selfie: true,
              require_live_capture: true,
              allowed_types: { 0: 'driving_license', 1: 'id_card', 2: 'passport' },
            },
          },
        },
        // Two taps in the same minute open one visit.
        `identity:${who.id}:${Math.floor(Date.now() / 60_000)}`,
      );
      return { ref: text(made['id']) ?? '', person: null, url: text(made['url']) };
    },
    async resume(ref) {
      const visit = await ask('GET', at(ref));
      return visit['status'] === 'requires_input' ? text(visit['url']) : null;
    },
    async read(ref) {
      const visit = await ask('GET', at(ref), { expand: { 0: 'verified_outputs.dob' } });
      switch (visit['status']) {
        case 'verified': {
          const found = part(visit['verified_outputs']);
          const born = part(found['dob']);
          const adult = isAdult(born);
          const person = personOf(found['first_name'], found['last_name'], [
            born['year'],
            born['month'],
            born['day'],
          ]);
          return {
            state: 'passed',
            ...(adult === undefined ? {} : { adult }),
            ...(person ? { person } : {}),
          };
        }
        case 'processing':
          return { state: 'pending' };
        case 'canceled':
          return { state: 'failed', problem: 'stopped' };
        default: {
          const code = text(part(visit['last_error'])['code']);
          if (!code) return { state: 'pending', problem: 'needs_you' };
          return {
            state: 'failed',
            problem: reasons[code] ?? (/^selfie_(?!document)/.test(code) ? 'selfie' : 'document'),
          };
        }
      }
    },
    async verify(body, headers) {
      const header = headers.get('stripe-signature');
      const good = await Promise.all(secrets.map((s) => isSigned(body, header, s.trim())));
      if (!good.includes(true)) return null;
      const event = JSON.parse(body) as Fields;
      const ref = text(part(part(event['data'])['object'])['id']);
      const id = text(event['id']);
      return id ? { id, type: text(event['type']) ?? '', refs: ref ? [ref] : [] } : null;
    },
    async erase(ref) {
      const visit = await ask('GET', at(ref));
      if (visit['redaction']) return;
      await ask('POST', `${at(ref)}/redact`);
    },
  };
}

export function checkr(env: Env, send: typeof fetch = fetch): Checker {
  const key = needed(env, 'CHECKR_API_KEY');
  const plan = needed(env, 'CHECKR_PACKAGE');
  const contact = needed(env, 'PRIVACY_EMAIL');
  const base =
    env['APP_ENV'] === 'production'
      ? 'https://api.checkr.com/v1'
      : 'https://api.checkr-staging.com/v1';
  async function ask(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    fields?: Fields,
    once?: string,
  ): Promise<{ status: number; body: Fields }> {
    const response = await send(`${base}${path}`, {
      method,
      headers: {
        authorization: `Basic ${btoa(`${key}:`)}`,
        ...(fields ? { 'content-type': 'application/json' } : {}),
        ...(once ? { 'idempotency-key': once } : {}),
      },
      ...(fields ? { body: JSON.stringify(fields) } : {}),
      signal: AbortSignal.timeout(20_000),
    });
    const body = part(await response.json().catch(() => ({})));
    if (!response.ok && response.status !== 404) {
      throw new Error(`Checkr answered ${response.status}`);
    }
    return { status: response.status, body };
  }

  return {
    fake: false,
    async start(who) {
      const minute = Math.floor(Date.now() / 60_000);
      const place = who.state ? { country: 'US', state: who.state } : { country: 'US' };
      const person = text(
        (await ask('POST', '/candidates', { email: who.email }, `candidate:${who.id}:${minute}`))
          .body['id'],
      );
      if (!person) throw new Error('Checkr made no candidate');
      // Their pages show the disclosure, collect the authorization, and keep both.
      const invited = await ask(
        'POST',
        '/invitations',
        { candidate_id: person, package: plan, work_locations: [place] },
        `invitation:${person}`,
      );
      return {
        ref: text(invited.body['id']) ?? '',
        person,
        url: text(invited.body['invitation_url']),
      };
    },
    async resume(ref) {
      const { body } = await ask('GET', `/invitations/${encodeURIComponent(ref)}`);
      return body['status'] === 'pending' ? text(body['invitation_url']) : null;
    },
    async read(ref, known) {
      let report = known;
      if (!report) {
        const { status, body } = await ask('GET', `/invitations/${encodeURIComponent(ref)}`);
        if (status === 404 || body['status'] === 'expired')
          return { state: 'failed', problem: 'stopped' };
        report = text(body['report_id']);
        if (!report) {
          return body['status'] === 'pending'
            ? { state: 'pending', problem: 'needs_you' }
            : { state: 'pending' };
        }
      }
      const { status, body } = await ask('GET', `/reports/${encodeURIComponent(report)}`);
      if (status === 404) throw new Error('Checkr has no such report');
      const outcome = { ...judge(body), report };
      const subject = text(body['candidate_id']);
      if (outcome.state !== 'passed' || !subject) return outcome;
      // Whose report it is. The database compares it with the ID they showed us.
      const candidate = await ask('GET', `/candidates/${encodeURIComponent(subject)}`);
      const { first_name, last_name, dob } = candidate.body;
      const person = personOf(first_name, last_name, (text(dob) ?? '').split('-'));
      return person ? { ...outcome, person } : outcome;
    },
    async verify(body, headers) {
      const good = same(await hmac(key, body), headers.get('x-checkr-signature') ?? '');
      if (!good) return null;
      const event = JSON.parse(body) as Fields;
      const about = part(part(event['data'])['object']);
      const id = text(event['id']);
      const refs = [about['id'], about['report_id'], about['candidate_id']].flatMap(
        (ref) => text(ref) ?? [],
      );
      return id ? { id, type: text(event['type']) ?? '', refs } : null;
    },
    async erase(person) {
      await ask('DELETE', `/candidates/${encodeURIComponent(person)}/pii`, {
        deletion_contact_email_address: contact,
      });
    },
  };
}

/**
 * "Ben Example|1990-2-3". Only the first given name counts, without accents: a license prints "BEN ALLEN" where people type "Ben".
 * Undefined when a part is missing.
 */
function personOf(first: unknown, last: unknown, born: unknown[]): string | undefined {
  const plain = (value: unknown) =>
    (text(value) ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim();
  const [given = ''] = plain(first).split(/\s+/);
  const birthday = born.map(Number);
  if (!given || !plain(last) || birthday.length !== 3 || !birthday.every(Boolean)) return undefined;
  return `${given} ${plain(last)}|${birthday.join('-')}`;
}

/** Only the state of a report is read. What it says stays with the company that made it. */
export function judge(report: Fields): CheckOutcome {
  const status = report['status'];
  const decided = report['adjudication'];
  if (status === 'dispute') return { state: 'review', problem: 'disputed' };
  if (decided === 'post_adverse_action') return { state: 'failed', problem: 'adverse' };
  if (decided === 'pre_adverse_action') return { state: 'review', problem: 'pre_adverse' };
  if (status === 'canceled') return { state: 'failed', problem: 'stopped' };
  if (status === 'pending') return { state: 'pending' };
  if (status === 'suspended' || status === 'paused') return { state: 'pending', problem: 'review' };
  const result = report['result'] ?? status;
  // Someone looked at it and approved them, or there was nothing to look at.
  if (decided === 'engaged' || (result === 'clear' && report['includes_canceled'] !== true)) {
    return { state: 'passed' };
  }
  return { state: 'review', problem: 'review' };
}

/** What the in-app test screen, or a test, says the provider found. */
export const FAKE_OUTCOMES: Record<CheckKind, Record<string, CheckOutcome>> = {
  identity: {
    passes: { state: 'passed', adult: true },
    under_18: { state: 'passed', adult: false },
    blurry: { state: 'failed', problem: 'document' },
    other_face: { state: 'failed', problem: 'selfie' },
    changed_mind: { state: 'failed', problem: 'declined' },
  },
  background: {
    clear: { state: 'passed' },
    needs_review: { state: 'review', problem: 'review' },
    pre_adverse: { state: 'review', problem: 'pre_adverse' },
    adverse: { state: 'failed', problem: 'adverse' },
    disputed: { state: 'review', problem: 'disputed' },
  },
};

export function fakeChecker(kind: CheckKind, store: FakeStore): Checker {
  return {
    fake: true,
    start: (who) =>
      Promise.resolve({
        ref: `fake_${kind}_${who.id}_${crypto.randomUUID()}`,
        person: kind === 'background' ? `fake_candidate_${who.id}` : null,
        url: null,
      }),
    resume: () => Promise.resolve(null),
    async read(ref) {
      const [found] = await store.list('check', ref);
      const outcome = FAKE_OUTCOMES[kind][String(found?.['outcome'])];
      if (!found || !outcome) return { state: 'pending', problem: 'needs_you' };
      return {
        ...outcome,
        ...(outcome.state === 'passed'
          ? { person: typeof found['person'] === 'string' ? found['person'] : ref }
          : {}),
        ...(kind === 'background' ? { report: `${ref}_report` } : {}),
      };
    },
    async verify(body, headers) {
      if (!(await isSigned(body, headers.get('stripe-signature'), FAKE_WEBHOOK_KEY))) return null;
      const event = JSON.parse(body) as { id: string; type: string; ref: string };
      return { id: event.id, type: event.type, refs: [event.ref] };
    },
    async erase(ref) {
      await store.put(`erased_${ref}`, 'erased', {});
    },
  };
}

export const checkers = (
  providers: ProviderConfig,
  env: Env,
  store: FakeStore,
): Record<CheckKind, Checker> => ({
  identity:
    providers.identity === 'stripe_identity' ? stripeIdentity(env) : fakeChecker('identity', store),
  background: providers.background === 'checkr' ? checkr(env) : fakeChecker('background', store),
});
