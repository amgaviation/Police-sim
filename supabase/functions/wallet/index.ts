// What a member's phone needs from the payment provider: adding a card, confirming a payment, and setting up payouts.
import { z } from 'zod';
import { memberships } from '../../../packages/shared/src/server/membership.ts';
import { payments } from '../../../packages/shared/src/server/payments/index.ts';
import { env, memberFrom, must, providers, server, store } from '../_shared/server.ts';

const money = payments(providers, env, store);
const pro = memberships(providers, env, store);
const site = env['SITE_URL'] ?? 'http://127.0.0.1:3000';

const asked = z.discriminatedUnion('do', [
  z.object({ do: z.literal('add_card') }),
  z.object({
    do: z.literal('card_added'),
    setup: z.string().max(200),
    test: z.string().max(20).optional(),
  }),
  z.object({ do: z.literal('confirm'), payment: z.uuid() }),
  z.object({ do: z.literal('confirmed'), payment: z.uuid() }),
  z.object({ do: z.literal('open_payouts') }),
  z.object({ do: z.literal('check_payouts') }),
  z.object({ do: z.literal('check_pro') }),
  z.object({ do: z.literal('fake_pro'), on: z.boolean() }),
]);
const refuse = (status: number, message: string) => Response.json({ message }, { status });

async function refreshAccount(account: string) {
  await must(
    server.rpc('refresh_payout_account', {
      account: { ...(await money.readPayoutAccount(account)) },
    }),
  );
}
async function refreshPro(member: string) {
  const now = await pro.read(member);
  await must(
    server.rpc('save_membership', {
      member,
      ...(now ? { ends: now.until, from_store: now.store, will_renew: now.renews } : {}),
    }),
  );
}

Deno.serve(async (request) => {
  const parsed = asked.safeParse(await request.json().catch(() => null));
  if (request.method !== 'POST' || !parsed.success) return refuse(400, 'bad_request');
  const body = parsed.data;
  const as = memberFrom(request);
  const token = request.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
  const { data } = await server.auth.getUser(token);
  if (!data.user) return refuse(401, 'sign_in');
  const member = data.user.id;

  try {
    if (['confirm', 'confirmed', 'check_payouts', 'check_pro'].includes(body.do)) {
      await must(as.rpc('may_check'));
    }
    switch (body.do) {
      case 'add_card': {
        await must(as.rpc('may_add_card'));
        const customer =
          (await must(server.rpc('find_payer', { member }))) ||
          (await must(
            server.rpc('save_payer', { member, customer: await money.createCustomer(member) }),
          ));
        if (!customer) return refuse(502, 'provider_problem');
        return Response.json({ ...(await money.startCard(customer)), customer, fake: money.fake });
      }
      case 'card_added': {
        await must(as.rpc('may_add_card'));
        const customer = await must(server.rpc('find_payer', { member }));
        const card = customer ? await money.finishCard(body.setup, customer, body.test) : null;
        if (!card) return refuse(409, 'card_not_saved');
        await must(server.rpc('save_card', { member, card: { ...card } }));
        return Response.json({});
      }
      case 'confirm':
      case 'confirmed': {
        const intent = await must(server.rpc('find_intent', { member, payment: body.payment }));
        if (!intent) return refuse(409, 'not_possible_now');
        if (body.do === 'confirm') {
          return Response.json({ ...(await money.startConfirm(intent)), fake: money.fake });
        }
        const found = await money.finishConfirm(intent);
        await must(server.rpc('note_intent', { intent, facts: { ...found } }));
        return Response.json({ ready: found.state === 'authorized' || found.state === 'captured' });
      }
      case 'open_payouts': {
        await must(as.rpc('may_set_up_payouts'));
        let account = await must(server.rpc('find_payout_account', { member }));
        if (!account) {
          account = await money.createPayoutAccount(member, data.user.email ?? '');
          await must(
            server.rpc('save_payout_account', {
              member,
              account: { ...(await money.readPayoutAccount(account)) },
            }),
          );
        }
        const link = await money.payoutLink(account, `${site}/payouts`);
        if (!link) await refreshAccount(account);
        return Response.json({ link });
      }
      case 'check_payouts': {
        const account = await must(server.rpc('find_payout_account', { member }));
        if (account) await refreshAccount(account);
        return Response.json({});
      }
      case 'check_pro':
        await refreshPro(member);
        return Response.json({});
      case 'fake_pro': {
        if (!pro.fake) return refuse(404, 'not_found');
        const until = new Date(Date.now() + (body.on ? 30 * 86_400_000 : -1000)).toISOString();
        await store.put(`fake_pro_${member}`, 'membership', { until, renews: body.on });
        await refreshPro(member);
        return Response.json({});
      }
    }
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    if (code === 'P0001') return refuse(409, message);
    if (code === '42501') return refuse(403, message);
    console.error(`${body.do}:`, error);
    return refuse(502, 'provider_problem');
  }
});
