import type { Database } from '@illdoit/shared';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';
import { secureStorage } from './secure-storage';

interface Extra {
  backend?: { url: string; key: string };
  apple: boolean;
  google: boolean;
}
const extra = Constants.expoConfig?.extra as Extra;

/** Which outside accounts this build is set up for. Buttons for the others are not shown. */
export const signInWith = { apple: extra.apple && Platform.OS === 'ios', google: extra.google };

/** The Supabase CLI gives every local install this same address and public key. */
function localBackend() {
  const computer = Constants.expoConfig?.hostUri?.split(':')[0] ?? '127.0.0.1';
  return {
    url: `http://${computer}:54321`,
    key: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
  };
}
const { url, key } = extra.backend ?? localBackend();

const SESSION_KEY = 'session';

/** True when this phone holds a session, even one it cannot refresh without a signal. */
export const hasSavedSession = async () => (await secureStorage.getItem(SESSION_KEY)) !== null;

export const backend = createClient<Database>(url, key, {
  auth: {
    storageKey: SESSION_KEY,
    storage: secureStorage,
    flowType: 'pkce',
    detectSessionInUrl: false,
    autoRefreshToken: true,
    persistSession: true,
  },
});

// Refresh the session only while the app is in front.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    void (state === 'active' ? backend.auth.startAutoRefresh() : backend.auth.stopAutoRefresh());
  });
}
