import { z } from 'zod';

/** Every external service, and the implementations that may stand behind its interface. */
export const PROVIDERS = {
  payments: ['fake', 'stripe'],
  identity: ['fake', 'stripe_identity'],
  background: ['fake', 'checkr'],
  sms: ['fake', 'twilio'],
  push: ['fake', 'expo'],
  email: ['fake', 'resend'],
  maps: ['fake', 'google'],
  weather: ['fake', 'nws'],
  image_moderation: ['fake', 'rekognition'],
  membership: ['fake', 'revenuecat'],
} as const;

export type ProviderName = keyof typeof PROVIDERS;
export type ProviderConfig = {
  [K in ProviderName]: (typeof PROVIDERS)[K][number];
};
export type AppEnv = 'development' | 'preview' | 'production';

const appEnvSchema = z.enum(['development', 'preview', 'production']);
export const PROVIDER_NAMES = Object.keys(PROVIDERS) as ProviderName[];

export class ProviderConfigError extends Error {
  override name = 'ProviderConfigError';
}

/**
 * Resolves provider choices from environment variables such as PROVIDER_PAYMENTS.
 * An unset provider means "fake", and production rejects fakes, so a forgotten
 * variable stops a production build instead of shipping a fake.
 */
export function resolveProviders(env: Readonly<Record<string, string | undefined>>): {
  appEnv: AppEnv;
  providers: ProviderConfig;
} {
  const parsedEnv = appEnvSchema.safeParse(env['APP_ENV'] ?? 'development');
  if (!parsedEnv.success) {
    throw new ProviderConfigError('APP_ENV must be development, preview, or production.');
  }
  const appEnv = parsedEnv.data;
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
