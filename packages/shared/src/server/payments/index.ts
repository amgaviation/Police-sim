import type { ProviderConfig } from '../../providers.ts';
import { fakePayments, type FakeStore } from './fake.ts';
import { stripe } from './stripe.ts';
import type { Payments } from './types.ts';

export function payments(
  providers: ProviderConfig,
  env: Readonly<Record<string, string | undefined>>,
  store: FakeStore,
): Payments {
  return providers.payments === 'stripe' ? stripe(env) : fakePayments(store);
}
