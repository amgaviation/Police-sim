import { identity } from '@illdoit/shared';
import {
  confirmPayment,
  handleURLCallback,
  initPaymentSheet,
  initStripe,
  PaymentSheetError,
  presentPaymentSheet,
} from '@stripe/stripe-react-native';
import * as Linking from 'expo-linking';
import { extra } from './backend';

/** Where a bank's own page comes back to. See +native-intent.ts. */
const back = `${identity.scheme}://stripe-redirect`;

async function withStripe<T>(work: () => Promise<T>): Promise<T> {
  if (!extra.stripe) throw new Error('provider_problem');
  await initStripe({
    publishableKey: extra.stripe.key,
    merchantIdentifier: extra.stripe.merchant,
    urlScheme: identity.scheme,
  });
  const links = Linking.addEventListener('url', ({ url }) => void handleURLCallback(url));
  try {
    return await work();
  } finally {
    links.remove();
  }
}

/** Stripe's own sheet: a card, Apple Pay, or Google Pay. The card's number never passes through us. False when they close it. */
export const enterCard = (card: { secret: string; session: string; customer: string }) =>
  withStripe(async () => {
    const ready = await initPaymentSheet({
      merchantDisplayName: identity.name,
      setupIntentClientSecret: card.secret,
      customerId: card.customer,
      customerSessionClientSecret: card.session,
      returnURL: back,
      style: 'automatic',
      applePay: { merchantCountryCode: 'US' },
      googlePay: {
        merchantCountryCode: 'US',
        currencyCode: 'USD',
        testEnv: extra.appEnv !== 'production',
      },
    });
    if (ready.error) throw new Error('provider_problem');
    const { error } = await presentPaymentSheet();
    if (error?.code === PaymentSheetError.Canceled) return false;
    if (error) throw new Error('card_not_saved');
    return true;
  });

/** Lets the customer's bank ask them to confirm a payment. The server then checks how it went. */
export const confirmWithBank = (payment: { secret: string; method: string | null }) =>
  withStripe(async () => {
    const { error } = await confirmPayment(
      payment.secret,
      payment.method
        ? {
            paymentMethodType: 'Card',
            paymentMethodData: { paymentMethodId: payment.method },
          }
        : undefined,
    );
    const why: string | undefined = error?.code;
    if (why === 'Canceled') return false;
    if (error) throw new Error('card_not_saved');
    return true;
  });
