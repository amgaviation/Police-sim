import 'server-only';
import {
  resolveBackend,
  resolveCaptcha,
  resolveReleaseConfig,
  type Database,
} from '@illdoit/shared';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

const release = resolveReleaseConfig(process.env);
export const { appEnv } = release;
/** For the check that a person is asking for a code. Null when it is off. */
export const siteKey = resolveCaptcha(process.env, release.providers);
/** The Supabase CLI gives every local install this same address and public key. */
export const place = resolveBackend(process.env, appEnv) ?? {
  url: 'http://127.0.0.1:54321',
  key: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
};

/** Scripts can't read the console's session, and other sites can't send it. It ends when the browser closes. */
export const sessionCookie = {
  name: 'console',
  httpOnly: true,
  sameSite: 'strict',
  secure: appEnv !== 'development',
  path: '/admin',
} as const;

/** Holds no session. For pages anyone can open. */
export const guest = () =>
  createClient<Database>(place.url, place.key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/** Acts as the staff member whose session the browser sent. */
export async function staff() {
  const jar = await cookies();
  return createServerClient<Database>(place.url, place.key, {
    cookieOptions: sessionCookie,
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (all) => {
        try {
          for (const { name, value, options } of all) {
            jar.set(name, value, { ...options, ...(value ? { maxAge: undefined } : {}) });
          }
        } catch {
          // A page can't set cookies. The proxy already refreshed the session before it ran.
        }
      },
    },
  });
}
