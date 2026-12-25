import { identity, type Database } from '@illdoit/shared';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';
import { secureStorage } from './secure-storage';

interface Extra {
  appEnv: 'development' | 'preview' | 'production';
  backend?: { url: string; key: string };
  /** Left out when this build uses the stand-ins. */
  stripe?: { key: string; merchant: string };
  revenuecat?: { ios: string; android: string };
  attestation?: { playProject: string };
  push?: { project: string };
  /** This build carries a key for Google's map on Android. */
  androidMap?: true;
  /** Asking for a code needs proof that a person is asking. */
  captcha?: true;
  apple: boolean;
  google: boolean;
}
export const extra = Constants.expoConfig?.extra as Extra;

/** Which outside accounts this build is set up for. Buttons for the others are not shown. */
export const signInWith = { apple: extra.apple && Platform.OS === 'ios', google: extra.google };

/** The computer this development build was served from. */
const computer = () => Constants.expoConfig?.hostUri?.split(':')[0] ?? '127.0.0.1';

/** A page on our website. */
export const site = (page: string) =>
  `${extra.backend ? `https://${identity.domain}` : `http://${computer()}:3000`}/${page}`;

/** The Supabase CLI gives every local install this same address and public key. */
function localBackend() {
  return {
    url: `http://${computer()}:54321`,
    key: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
  };
}
export const { url, key } = extra.backend ?? localBackend();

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

/** Why one of our server functions refused, or that it could not be reached. */
export async function answerOf(error: unknown): Promise<string> {
  const { context } = error as { context?: unknown };
  if (!(context instanceof Response)) return 'network request failed';
  const { message } = (await context.json().catch(() => ({}))) as { message?: string };
  return message ?? '';
}
