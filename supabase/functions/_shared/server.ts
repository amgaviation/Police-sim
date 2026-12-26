import { createClient } from '@supabase/supabase-js';
import type { Database, Json } from '../../../packages/shared/src/database.ts';
import { needed, resolveServerConfig } from '../../../packages/shared/src/server/config.ts';
import type { FakeStore } from '../../../packages/shared/src/server/payments/fake.ts';

export const env = Deno.env.toObject();
export const { providers } = resolveServerConfig(env);
const url = needed(env, 'SUPABASE_URL');
const keyIn = (name: string) => (JSON.parse(needed(env, name)) as { default: string }).default;

/** Can do anything the database lets the server do. Never act on a member's word with it. */
export const server = createClient<Database>(url, keyIn('SUPABASE_SECRET_KEYS'), {
  auth: { persistSession: false },
});
/** Acts as the member who sent the request, so the database decides what they may do. */
export const memberFrom = (request: Request) =>
  createClient<Database>(url, keyIn('SUPABASE_PUBLISHABLE_KEYS'), {
    auth: { persistSession: false },
    global: { headers: { authorization: request.headers.get('authorization') ?? '' } },
  });

/** Throws when the database refuses, so a caller never carries on by mistake. */
export async function must<T>(
  asked: PromiseLike<{ data: T; error: { message: string; code: string } | null }>,
): Promise<T> {
  const { data, error } = await asked;
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data;
}

/** The member who sent the request, or null when their sign-in is not good. */
export async function whoAsks(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
  return (await server.auth.getUser(token)).data.user;
}
export const refuse = (status: number, message: string) => Response.json({ message }, { status });
/** Turns what the database refused into an answer the app has words for. */
export function explain(what: string, error: unknown): Response {
  const { code, message } = error as { code?: string; message: string };
  if (code === 'P0001') return refuse(409, message);
  if (code === '42501') return refuse(403, message);
  console.error(`${what}:`, error);
  return refuse(502, 'provider_problem');
}

/** These two functions exist only on a developer's computer. */
export const store: FakeStore = {
  async put(id, kind, data) {
    await must(server.rpc('fake_put', { id, kind, data: data as Json }));
  },
  async list(kind, id, since) {
    const rows = await must(
      server.rpc('fake_list', {
        of_kind: kind,
        ...(id ? { only_id: id } : {}),
        ...(since ? { since: since.toISOString() } : {}),
      }),
    );
    return rows as Record<string, unknown>[];
  },
};
