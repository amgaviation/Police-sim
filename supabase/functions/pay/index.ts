// Does what the database has decided about money. Woken by the database: see 20261225070000_payments.sql.
import type { Json } from '../../../packages/shared/src/database.ts';
import { payments } from '../../../packages/shared/src/server/payments/index.ts';
import type { MoneyOp } from '../../../packages/shared/src/server/payments/types.ts';
import { env, must, providers, server, store } from '../_shared/server.ts';

const provider = payments(providers, env, store);
const day = 86_400_000;

/** Compares yesterday, in UTC, with the provider's own records. */
async function reconcile(sender_key: string) {
  const today = Math.floor(Date.now() / day) * day;
  // A little more than the day, because the two clocks never agree exactly.
  const rows = await provider.history(new Date(today - 2 * day), new Date(today + 2 * 3_600_000));
  const for_day = new Date(today - day).toISOString().slice(0, 10);
  return must(server.rpc('reconcile', { sender_key, for_day, rows: rows as unknown as Json }));
}

async function work(sender_key: string) {
  const stop = Date.now() + 40_000;
  let done = 0;
  for (;;) {
    const ops = (await must(server.rpc('claim_money', { sender_key }))) as unknown as MoneyOp[];
    if (!ops.length) return done;
    await Promise.all(
      ops.map(async (op) => {
        const outcome = await provider.perform(op);
        if ('again' in outcome) console.error(`${op.kind} ${op.id}: ${outcome.again}`);
        // If this fails, the same thing is claimed again later and looked up before it is repeated.
        await must(server.rpc('finish_money', { op: op.id, outcome })).catch((error: unknown) => {
          console.error(`${op.kind} ${op.id} was not recorded:`, error);
        });
      }),
    );
    done += ops.length;
    if (Date.now() > stop) return done;
  }
}

Deno.serve(async (request) => {
  const key = request.headers.get('x-sender-key') ?? '';
  try {
    if (new URL(request.url).searchParams.has('reconcile')) {
      return Response.json({ problems: await reconcile(key) });
    }
    return Response.json({ done: await work(key) });
  } catch (error) {
    if ((error as { code?: string }).code === '42501') return new Response(null, { status: 403 });
    console.error(error);
    return new Response(null, { status: 500 });
  }
});
