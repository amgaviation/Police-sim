import { identity } from './identity.ts';

/** Every external service, and the implementations that may stand behind its interface. */
export const PROVIDERS = {
  payments: ['fake', 'stripe'],
  identity: ['fake', 'stripe_identity'],
  background: ['fake', 'checkr'],
  sms: ['fake', 'twilio'],
  push: ['fake', 'expo'],
  email: ['fake', 'resend'],
  // Turns a street address into a point, for watching someone arrive.
  maps: ['fake', 'census'],
  weather: ['fake', 'nws'],
  image_moderation: ['fake', 'rekognition'],
  membership: ['fake', 'revenuecat'],
  // Whether a phone runs our real app: App Attest on iPhone, Play Integrity on Android.
  attestation: ['fake', 'platform'],
  // Whether a person is asking for a sign-in code, not a script.
  captcha: ['fake', 'turnstile'],
} as const;

export type ProviderName = keyof typeof PROVIDERS;
export type ProviderConfig = {
  [K in ProviderName]: (typeof PROVIDERS)[K][number];
};
export type AppEnv = 'development' | 'preview' | 'production';

const APP_ENVS: readonly string[] = ['development', 'preview', 'production'] satisfies AppEnv[];
export const PROVIDER_NAMES = Object.keys(PROVIDERS) as ProviderName[];

export class ProviderConfigError extends Error {
  override name = 'ProviderConfigError';
}

/**
 * Resolves provider choices from environment variables such as PROVIDER_PAYMENTS.
 * An unset provider means "fake", and production rejects fakes.
 * This checks which implementation is chosen, not whether its keys work.
 */
export function resolveProviders(env: Readonly<Record<string, string | undefined>>): {
  appEnv: AppEnv;
  providers: ProviderConfig;
} {
  const named = env['APP_ENV'] ?? 'development';
  if (!APP_ENVS.includes(named)) {
    throw new ProviderConfigError('APP_ENV must be development, preview, or production.');
  }
  const appEnv = named as AppEnv;
  const chosen: Partial<Record<ProviderName, string>> = {};
  const fakes: string[] = [];

  for (const name of PROVIDER_NAMES) {
    const variable = `PROVIDER_${name.toUpperCase()}`;
    const value = env[variable] ?? 'fake';
    const allowed: readonly string[] = PROVIDERS[name];
    if (!allowed.includes(value)) {
      throw new ProviderConfigError(`${variable} must be one of: ${allowed.join(', ')}.`);
    }
    if (value === 'fake') fakes.push(variable);
    chosen[name] = value;
  }

  if (appEnv === 'production' && fakes.length > 0) {
    throw new ProviderConfigError(`Production cannot use fake providers: ${fakes.join(', ')}.`);
  }
  return { appEnv, providers: chosen as ProviderConfig };
}

const isPlaceholder = (id: typeof identity) =>
  id.bundleId.startsWith('com.example.') || /(^|\.)example(\.(com|org|net))?$/.test(id.domain);

/** Where the app finds its backend. The local one needs no keys; every other build must name its own. */
export function resolveBackend(
  env: Readonly<Record<string, string | undefined>>,
  appEnv: AppEnv,
): { url: string; key: string } | null {
  const url = env['EXPO_PUBLIC_SUPABASE_URL'];
  const key = env['EXPO_PUBLIC_SUPABASE_KEY'];
  if (url && key) {
    if (!key.startsWith('sb_publishable_')) {
      throw new ProviderConfigError('EXPO_PUBLIC_SUPABASE_KEY must be a publishable key.');
    }
    if (appEnv !== 'development' && !url.startsWith('https://')) {
      throw new ProviderConfigError('EXPO_PUBLIC_SUPABASE_URL must use https.');
    }
    return { url, key };
  }
  if (appEnv !== 'development' || url || key) {
    throw new ProviderConfigError(
      'Set both EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY.',
    );
  }
  return null;
}

/** What the app itself needs to take cards and sell Pro. Null for each that is a fake. These keys are public. */
export function resolveStoreKeys(
  env: Readonly<Record<string, string | undefined>>,
  { appEnv, providers }: ReturnType<typeof resolveProviders>,
) {
  const need = (variable: string, starts: RegExp): string => {
    const value = env[variable];
    if (!value || !starts.test(value)) {
      throw new ProviderConfigError(`${variable} is missing or is the wrong kind of key.`);
    }
    return value;
  };
  return {
    // A test key in production would take no money, and a live key anywhere else would take real money.
    stripe:
      providers.payments === 'stripe'
        ? {
            key: need(
              'STRIPE_PUBLISHABLE_KEY',
              appEnv === 'production' ? /^pk_live_/ : /^pk_test_/,
            ),
            merchant: env['APPLE_MERCHANT_ID'] ?? `merchant.${identity.bundleId}`,
          }
        : null,
    revenuecat:
      providers.membership === 'revenuecat'
        ? {
            ios: need('REVENUECAT_IOS_KEY', /^(appl|test)_/),
            android: need('REVENUECAT_ANDROID_KEY', /^(goog|test)_/),
          }
        : null,
    /** The project notifications are sent for. Not a secret. */
    push:
      providers.push === 'expo'
        ? {
            project: need('EAS_PROJECT_ID', /^[0-9a-f-]{36}$/),
            /** Where the build finds Firebase's file. Android cannot get a notification without it. */
            firebase: need('GOOGLE_SERVICES_JSON', /./),
          }
        : null,
    /** Google's map on Android. Apple's needs no key. Restrict it to this app in the Google console. */
    maps:
      providers.maps === 'census' ? { androidKey: need('GOOGLE_MAPS_ANDROID_KEY', /^AIza/) } : null,
    /** Google Play's proof that a phone runs our app. Apple's needs nothing here. */
    attestation:
      providers.attestation === 'platform'
        ? { playProject: need('GOOGLE_CLOUD_PROJECT_NUMBER', /^\d+$/) }
        : null,
  };
}

/** The website's public key for the check that a person is asking. Null for the fake. Auth holds the secret half and does the checking. */
export function resolveCaptcha(
  env: Readonly<Record<string, string | undefined>>,
  providers: ProviderConfig,
): string | null {
  if (providers.captcha === 'fake') return null;
  const key = env['TURNSTILE_SITE_KEY'];
  if (!key || !/^[0-9]x[\w-]{10,}$/.test(key)) {
    throw new ProviderConfigError('TURNSTILE_SITE_KEY is missing or is the wrong kind of key.');
  }
  return key;
}

export function requireNamedRelease(env: Readonly<Record<string, string | undefined>>) {
  const releaseBuild =
    env['NODE_ENV'] === 'production' || Boolean(env['EAS_BUILD']) || Boolean(env['VERCEL']);
  if (releaseBuild && !env['APP_ENV']) {
    throw new ProviderConfigError(
      'A release build must set APP_ENV to development, preview, or production.',
    );
  }
}

/**
 * The gate every build passes through. Stricter than resolveProviders:
 * - a release build must name its environment, so forgetting APP_ENV cannot ship fakes;
 * - a host's production target must be built as production;
 * - production needs a real bundle ID and domain.
 */
export function resolveReleaseConfig(
  env: Readonly<Record<string, string | undefined>>,
  appIdentity: typeof identity = identity,
) {
  requireNamedRelease(env);
  const resolved = resolveProviders(env);
  const productionTarget =
    env['VERCEL_ENV'] === 'production' || env['EAS_BUILD_PROFILE'] === 'production';
  if (productionTarget && resolved.appEnv !== 'production') {
    throw new ProviderConfigError('A production deployment must set APP_ENV=production.');
  }
  if (resolved.appEnv === 'production' && isPlaceholder(appIdentity)) {
    throw new ProviderConfigError(
      'Production needs the real bundle ID and domain in packages/shared/identity.json.',
    );
  }
  return resolved;
}
