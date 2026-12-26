// Messages from the payment, membership, and checking providers. Each one is only a hint to go and read the record again.
import { checkers } from '../../../packages/shared/src/server/checks.ts';
import { memberships } from '../../../packages/shared/src/server/membership.ts';
import { payments } from '../../../packages/shared/src/server/payments/index.ts';
import type { Notice } from '../../../packages/shared/src/server/payments/types.ts';
import { env, must, providers, server, store } from '../_shared/server.ts';

const money = payments(providers, env, store);
const pro = memberships(providers, env, store);
const checks = checkers(providers, env, store);
const largest = 1024 * 1024;

async function followUp({ about, ref, account }: Notice): Promise<void> {
  switch (about) {
    case 'intent':
      await must(
        server.rpc('note_intent', { intent: ref, facts: { ...(await money.readIntent(ref)) } }),
      );
      return;
    case 'dispute': {
      const found = await money.readDispute(ref);
      if (!found) return;
      const { charge, cents, cost, state, taken, returned } = found;
      await must(
        server.rpc('note_bank_dispute', {
          dispute: ref,
          charge,
          amount: cents,
          cost,
          now_is: state,
          taken,
          ...(returned ? { returned } : {}),
        }),
      );
      return;
    }
    case 'payout': {
      // Without an account it is our own payout, which the daily check records.
      const found = account ? await money.readPayout(account, ref) : null;
      if (!account || !found) return;
      const { cents, state, arrives_on } = found;
      await must(
        server.rpc('note_payout', {
          account,
          payout: ref,
          amount: cents,
          now_is: state,
          arrives: arrives_on,
        }),
      );
      return;
    }
    case 'account':
      await must(
        server.rpc('refresh_payout_account', {
          account: { ...(await money.readPayoutAccount(ref)) },
        }),
      );
      return;
    case 'refund': {
      const entry = await money.readFailedRefund(ref);
      if (entry) await must(server.rpc('note_refund_failed', { refund: ref, entry }));
      return;
    }
    case null:
  }
}

async function once(id: string, kind: string, act: () => Promise<void>): Promise<Response> {
  if (!(await must(server.rpc('event_seen', { event: id })))) {
    await act();
    await must(server.rpc('event_done', { event: id, kind }));
  }
  return new Response(null, { status: 200 });
}

Deno.serve(async (request) => {
  const from = new URL(request.url).pathname.split('/').at(-1);
  if (request.method !== 'POST' || Number(request.headers.get('content-length') ?? 0) > largest) {
    return new Response(null, { status: 400 });
  }
  const body = await request.text();
  try {
    if (from === 'payments') {
      const notice = await money.verify(body, request.headers);
      if (!notice) return new Response(null, { status: 400 });
      return await once(notice.id, notice.type, () => followUp(notice));
    }
    if (from === 'membership') {
      const event = await pro.verify(body, request.headers);
      if (!event) return new Response(null, { status: 400 });
      return await once(event.id, event.type, async () => {
        for (const member of event.members) {
          const now = await pro.read(member);
          await must(
            server.rpc('save_membership', {
              member,
              ...(now ? { ends: now.until, from_store: now.store, will_renew: now.renews } : {}),
            }),
          );
        }
      });
    }
    if (from === 'identity' || from === 'background') {
      const event = await checks[from].verify(body, request.headers);
      if (!event) return new Response(null, { status: 400 });
      return await once(event.id, event.type, async () => {
        for (const any_ref of event.refs) {
          const [found] = (await must(server.rpc('find_check', { any_ref }))) ?? [];
          if (found?.kind !== from) continue;
          const read_at = new Date().toISOString();
          const outcome = { ...(await checks[from].read(found.ref, found.report)), read_at };
          await must(server.rpc('note_check', { ref: found.ref, outcome }));
          return;
        }
      });
    }
    return new Response(null, { status: 404 });
  } catch (error) {
    // Every provider sends it again after an error.
    console.error('A provider message was not handled:', error);
    return new Response(null, { status: 500 });
  }
});
