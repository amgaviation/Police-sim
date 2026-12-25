import { ProviderConfigError, resolveProviders } from '../providers.ts';

type Env = Readonly<Record<string, string | undefined>>;

/**
 * The provider guard for code that runs on the server.
 * A hosted function must name its environment, so forgetting APP_ENV cannot leave fakes running.
 */
export function resolveServerConfig(env: Env) {
  if (!env['APP_ENV'] && env['SUPABASE_URL']?.startsWith('https://')) {
    throw new ProviderConfigError('A hosted function must set APP_ENV.');
  }
  return resolveProviders(env);
}

export function needed(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new ProviderConfigError(`${name} is not set.`);
  return value;
}
