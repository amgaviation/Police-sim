type Store = typeof import('./store');
// Pro is bought through the App Store or Google Play, never in a browser.
const phoneOnly = () => Promise.reject(new Error('phone_only'));
export const realStore: Store['realStore'] = false;
export const storePrice: Store['storePrice'] = phoneOnly;
export const buyPro: Store['buyPro'] = phoneOnly;
export const restorePro: Store['restorePro'] = phoneOnly;
export const managePlan: Store['managePlan'] = phoneOnly;
