// Cards are only entered in the phone app. The browser version is for development, with made-up cards.
const phoneOnly = (): Promise<boolean> => Promise.reject(new Error('phone_only'));
export const enterCard: typeof import('./card-sheet').enterCard = phoneOnly;
export const confirmWithBank: typeof import('./card-sheet').confirmWithBank = phoneOnly;
