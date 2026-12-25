// Messages from the payment and membership providers. Each one is only a hint to go and read the record again.
import { memberships } from '../../../packages/shared/src/server/membership.ts';
import { payments } from '../../../packages/shared/src/server/payments/index.ts';
import type { Notice } from '../../../packages/shared/src/server/payments/types.ts';
import { env, must, providers, server, store } from '../_shared/server.ts';

const money = payments(providers, env, store);
const pro = memberships(providers, env, store);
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
    return new Response(null, { status: 404 });
  } catch (error) {
    // Both providers send it again after an error.
    console.error('A provider message was not handled:', error);
    return new Response(null, { status: 500 });
  }
});
