import type { ProviderConfig } from '../providers.ts';
import { needed } from './config.ts';
import { FAKE_WEBHOOK_KEY, type FakeStore } from './payments/fake.ts';
import { isSigned } from './signature.ts';

export interface Membership {
  until: string;
  store: string;
  renews: boolean;
}
export interface Memberships {
  fake: boolean;
  /** Null when the signature is wrong. A purchase can move between members, so one message can name several. */
  verify(
    body: string,
    headers: Headers,
  ): Promise<{ id: string; type: string; members: string[] } | null>;
  /** What the stores say now. Null when there is no membership. */
  read(member: string): Promise<Membership | null>;
  /** Removes what the provider keeps about someone who deleted their account. It does not cancel a store subscription. */
  erase(member: string): Promise<void>;
}

type Env = Readonly<Record<string, string | undefined>>;
type Fields = Record<string, unknown>;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const part = (value: unknown) => (value && typeof value === 'object' ? (value as Fields) : {});
/** The name of the entitlement in RevenueCat. */
const ENTITLEMENT = 'pro';

function named(body: string) {
  const event = part((JSON.parse(body) as Fields)['event']);
  if (typeof event['id'] !== 'string') return null;
  const ids = [
    'app_user_id',
    'original_app_user_id',
    'aliases',
    'transferred_from',
    'transferred_to',
  ].flatMap((name) => event[name] ?? []);
  const members = new Set(
    ids.filter((id): id is string => typeof id === 'string' && uuid.test(id)),
  );
  return {
    id: event['id'],
    type: typeof event['type'] === 'string' ? event['type'] : '',
    members: [...members],
  };
}

export function revenueCat(env: Env, send: typeof fetch = fetch): Memberships {
  const key = needed(env, 'REVENUECAT_SECRET_KEY');
  const secret = needed(env, 'REVENUECAT_WEBHOOK_SECRET');
  return {
    fake: false,
    async verify(body, headers) {
      const good = await isSigned(body, headers.get('x-revenuecat-webhook-signature'), secret);
      return good ? named(body) : null;
    },
    async read(member) {
      const response = await send(
        `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(member)}`,
        {
          headers: { authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (!response.ok) throw new Error(`RevenueCat answered ${response.status}`);
      const subscriber = part(((await response.json()) as Fields)['subscriber']);
      const entitlements = part(subscriber['entitlements']);
      if (!Object.hasOwn(entitlements, ENTITLEMENT)) return null;
      const pro = part(entitlements[ENTITLEMENT]);
      const bought = part(part(subscriber['subscriptions'])[String(pro['product_identifier'])]);
      // No end date means it never ends. A payment problem gives some days of grace after the end.
      const ends = [pro['expires_date'], pro['grace_period_expires_date']]
        .filter((date): date is string => typeof date === 'string')
        .map((date) => Date.parse(date));
      return {
        until: ends.length ? new Date(Math.max(...ends)).toISOString() : '2100-01-01T00:00:00.000Z',
        store: typeof bought['store'] === 'string' ? bought['store'] : 'unknown',
        renews: !bought['unsubscribe_detected_at'],
      };
    },
    async erase(member) {
      const response = await send(
        `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(member)}`,
        {
          method: 'DELETE',
          headers: { authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (!response.ok && response.status !== 404)
        throw new Error(`RevenueCat answered ${response.status}`);
    },
  };
}

export function fakeMemberships(store: FakeStore): Memberships {
  return {
    fake: true,
    async verify(body, headers) {
      const good = await isSigned(
        body,
        headers.get('x-revenuecat-webhook-signature'),
        FAKE_WEBHOOK_KEY,
      );
      return good ? named(body) : null;
    },
    async read(member) {
      const [found] = await store.list('membership', `fake_pro_${member}`);
      if (!found) return null;
      return {
        until: String(found['until']),
        store: 'test_store',
        renews: found['renews'] === true,
      };
    },
    erase: () => Promise.resolve(),
  };
}

export const memberships = (providers: ProviderConfig, env: Env, store: FakeStore): Memberships =>
  providers.membership === 'revenuecat' ? revenueCat(env) : fakeMemberships(store);
