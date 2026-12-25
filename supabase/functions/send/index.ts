// Sends waiting texts and emails. Woken by the database: see 20261225040000_sender.sql.
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../../packages/shared/src/database.ts';
import { needed, resolveServerConfig } from '../../../packages/shared/src/server/config.ts';
import { messengers } from '../../../packages/shared/src/server/messages.ts';

const env = Deno.env.toObject();
const { providers } = resolveServerConfig(env);
const by = messengers(providers, env);
const keys = JSON.parse(needed(env, 'SUPABASE_SECRET_KEYS')) as { default: string };
const database = createClient<Database>(needed(env, 'SUPABASE_URL'), keys.default, {
  auth: { persistSession: false },
});
const working: Partial<Record<keyof typeof by, Promise<void>>> = {};

/** Tests a provider's keys once, before its first message. One bad key never stops the other channel. */
function check(channel: keyof typeof by): Promise<void> {
  return (working[channel] ??= by[channel].check().catch((error: unknown) => {
    delete working[channel];
    throw error;
  }));
}

Deno.serve(async (request) => {
  const claimed = await database.rpc('claim_messages', {
    sender_key: request.headers.get('x-sender-key') ?? '',
  });
  if (claimed.error) {
    return new Response(null, { status: claimed.error.code === '42501' ? 403 : 500 });
  }
  let sent = 0;
  await Promise.all(
    claimed.data.map(async ({ id, channel, ...message }) => {
      const kind = channel === 'sms' ? 'sms' : 'email';
      const messenger = by[kind];
      let problem: string | undefined;
      try {
        await check(kind);
        await messenger.send({ id, ...message });
        sent += 1;
      } catch (error) {
        problem = error instanceof Error ? error.message : 'Unknown problem';
        console.error(`Message ${id}: ${problem}`);
      }
      await database.rpc('finish_message', {
        message_id: id,
        keep_body: messenger.fake,
        ...(problem ? { problem } : {}),
      });
    }),
  );
  return Response.json({ sent });
});
