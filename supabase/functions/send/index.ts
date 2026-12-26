// Sends waiting texts, emails, and notifications. Woken by the database: see 20261225040000_sender.sql.
import { messengers } from '../../../packages/shared/src/server/messages.ts';
import { pusher } from '../../../packages/shared/src/server/push.ts';
import { env, must, providers, server } from '../_shared/server.ts';

const by = messengers(providers, env);
const phones = pusher(providers, env);
const working: Partial<Record<keyof typeof by, Promise<void>>> = {};

/** Tests a provider's keys once, before its first message. One bad key never stops the other channel. */
function check(channel: keyof typeof by): Promise<void> {
  return (working[channel] ??= by[channel].check().catch((error: unknown) => {
    delete working[channel];
    throw error;
  }));
}
const why = (error: unknown) => (error instanceof Error ? error.message : 'Unknown problem');
async function finish(id: number, keep_body: boolean, problem?: string) {
  if (problem) console.error(`Message ${id}: ${problem}`);
  await server.rpc('finish_message', {
    message_id: id,
    keep_body,
    ...(problem ? { problem } : {}),
  });
}

/** Asks what became of notifications sent a while ago, and forgets phones the app was removed from. */
async function receipts(sender_key: string) {
  const tickets = (await must(server.rpc('claim_receipts', { sender_key }))) ?? [];
  if (tickets.length) {
    const { arrived, gone, problems } = await phones.receipts(tickets);
    if (problems.length) console.error(`Notifications failed: ${problems.join(', ')}`);
    await must(server.rpc('finish_receipts', { arrived, gone }));
  }
  return tickets.length;
}

async function work(sender_key: string) {
  const claimed = (await must(server.rpc('claim_messages', { sender_key }))) ?? [];
  const pushes = claimed.filter((m) => m.channel === 'push');
  await Promise.all([
    ...claimed
      .filter((m) => m.channel !== 'push')
      .map(async ({ id, channel, recipient, subject, body }) => {
        const kind = channel === 'sms' ? 'sms' : 'email';
        try {
          await check(kind);
          await by[kind].send({ id, recipient, subject, body });
          await finish(id, by[kind].fake);
        } catch (error) {
          await finish(id, by[kind].fake, why(error));
        }
      }),
    (async () => {
      if (!pushes.length) return;
      const said = await phones
        .send(pushes)
        .catch((error: unknown) => pushes.map(() => ({ problem: why(error) })));
      await Promise.all(
        pushes.map(async ({ id }, i) => {
          const answer = said[i] ?? { problem: 'No answer' };
          if (!('problem' in answer)) {
            await server.rpc('note_push', {
              message_id: id,
              ...('gone' in answer
                ? { gone: true }
                : answer.ticket
                  ? { ticket: answer.ticket }
                  : {}),
            });
          }
          await finish(id, phones.fake, 'problem' in answer ? answer.problem : undefined);
        }),
      );
    })(),
  ]);
  return claimed.length;
}

Deno.serve(async (request) => {
  const key = request.headers.get('x-sender-key') ?? '';
  try {
    if (new URL(request.url).searchParams.has('receipts')) {
      return Response.json({ asked: await receipts(key) });
    }
    // One wake-up stands for everything that was waiting, however much that is.
    const stop = Date.now() + 40_000;
    let sent = 0;
    for (;;) {
      const some = await work(key);
      sent += some;
      if (!some || Date.now() > stop) return Response.json({ sent });
    }
  } catch (error) {
    if ((error as { code?: string }).code === '42501') return new Response(null, { status: 403 });
    console.error(error);
    return new Response(null, { status: 500 });
  }
});
