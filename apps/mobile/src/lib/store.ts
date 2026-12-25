import { Platform } from 'react-native';
import Purchases, { type PurchasesPackage } from 'react-native-purchases';
import { extra } from './backend';

const keys = extra.revenuecat;
/** False when this build sells a made-up Pro instead of going to a store. */
export const realStore = keys !== undefined;

/** The store account is tied to our member ID, never to a device, so Pro follows the person who bought it. */
async function connect(member: string) {
  if (!keys) throw new Error('provider_problem');
  if (await Purchases.isConfigured()) await Purchases.logIn(member);
  else
    Purchases.configure({
      apiKey: Platform.OS === 'ios' ? keys.ios : keys.android,
      appUserID: member,
    });
}
async function monthly(member: string): Promise<PurchasesPackage> {
  await connect(member);
  const found = (await Purchases.getOfferings()).current?.monthly;
  if (!found) throw new Error('provider_problem');
  return found;
}

/** The store's own price, in the shopper's currency. */
export const storePrice = async (member: string) => (await monthly(member)).product.priceString;

/** False when they back out. */
export async function buyPro(member: string): Promise<boolean> {
  try {
    await Purchases.purchasePackage(await monthly(member));
    return true;
  } catch (error) {
    if ((error as { userCancelled?: boolean | null }).userCancelled) return false;
    throw error;
  }
}
/** For a new phone. Only from a button, because the store may ask for a password. */
export async function restorePro(member: string) {
  await connect(member);
  await Purchases.restorePurchases();
}
/** Where to cancel or change the plan. */
export async function managePlan(member: string): Promise<string | null> {
  await connect(member);
  return (await Purchases.getCustomerInfo()).managementURL;
}
