// Removes what is kept outside the database about someone who deleted their account. Woken by the database: see 20261225080000_trust.sql.
import { appleLink } from '../../../packages/shared/src/server/apple.ts';
import { checkers } from '../../../packages/shared/src/server/checks.ts';
import { memberships } from '../../../packages/shared/src/server/membership.ts';
import { payments } from '../../../packages/shared/src/server/payments/index.ts';
import { env, must, providers, server, store } from '../_shared/server.ts';

const money = payments(providers, env, store);
const pro = memberships(providers, env, store);
const apple = appleLink(env);
const checks = checkers(providers, env, store);

async function erase(kind: string, ref: string): Promise<void> {
  switch (kind) {
    case 'photo': {
      const { error } = await server.storage.from('job-photos').remove([ref, `${ref}-still`]);
      if (error) throw error;
      return;
    }
    case 'customer':
      return money.eraseCustomer(ref);
    case 'membership':
      return pro.erase(ref);
    case 'identity':
    case 'background':
      return checks[kind].erase(ref);
    case 'apple':
      if (!apple) throw new Error('No key for Sign in with Apple');
      return apple.revoke(ref);
    default:
      throw new Error(`Nothing erases ${kind}`);
  }
}

Deno.serve(async (request) => {
  const sender_key = request.headers.get('x-sender-key') ?? '';
  const stop = Date.now() + 40_000;
  let done = 0;
  try {
    for (;;) {
      const todo = (await must(server.rpc('claim_erasures', { sender_key }))) ?? [];
      if (!todo.length || Date.now() > stop) return Response.json({ done });
      for (const { id, kind, ref } of todo) {
        const problem = await erase(kind, ref).then(
          () => null,
          (error: unknown) => (error instanceof Error ? error.message : 'Unknown problem'),
        );
        if (problem) console.error(`${kind} ${id} was not erased: ${problem}`);
        await must(server.rpc('finish_erasure', { erasure: id, ...(problem ? { problem } : {}) }));
      }
      done += todo.length;
    }
  } catch (error) {
    if ((error as { code?: string }).code === '42501') return new Response(null, { status: 403 });
    console.error(error);
    return new Response(null, { status: 500 });
  }
});
