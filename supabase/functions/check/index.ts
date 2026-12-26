// ID and background checks on the provider's own pages, and proof that a phone runs our real app.
import { z } from 'zod';
import { attestation } from '../../../packages/shared/src/server/attestation.ts';
import { checkers, FAKE_OUTCOMES } from '../../../packages/shared/src/server/checks.ts';
import {
  env,
  explain,
  memberFrom,
  must,
  providers,
  refuse,
  server,
  store,
  whoAsks,
} from '../_shared/server.ts';

const checks = checkers(providers, env, store);
const phones = attestation(providers, env);
const site = env['SITE_URL'] ?? 'http://127.0.0.1:3000';
const kind = z.enum(['identity', 'background']);
const long = z.string().max(20_000).optional();
const asked = z.discriminatedUnion('do', [
  z.object({ do: z.literal('start'), kind }),
  z.object({ do: z.literal('refresh'), kind }),
  z.object({
    do: z.literal('fake'),
    kind,
    outcome: z.string().max(40),
    person: z.string().max(80).optional(),
  }),
  z.object({
    do: z.literal('prove'),
    phone: z.uuid(),
    platform: z.enum(['ios', 'android']),
    key: long,
    attestation: long,
    assertion: long,
    token: long,
  }),
]);

/** Asks the provider how the member's visit stands and records it. */
async function refresh(member: string, of: 'identity' | 'background') {
  const ref = await must(server.rpc('my_open_check', { member, kind: of }));
  if (!ref) return;
  const [found] = (await must(server.rpc('find_check', { any_ref: ref }))) ?? [];
  // Taken before asking, so a slow old answer never replaces a newer one.
  const read_at = new Date().toISOString();
  const outcome = { ...(await checks[of].read(ref, found?.report ?? null)), read_at };
  await must(server.rpc('note_check', { ref, outcome }));
}

Deno.serve(async (request) => {
  const parsed = asked.safeParse(await request.json().catch(() => null));
  if (request.method !== 'POST' || !parsed.success) return refuse(400, 'bad_request');
  const body = parsed.data;
  const as = memberFrom(request);
  const user = await whoAsks(request);
  if (!user) return refuse(401, 'sign_in');
  const member = user.id;

  try {
    switch (body.do) {
      case 'start': {
        const provider = checks[body.kind];
        const open = await must(as.rpc('may_start_check', { kind: body.kind }));
        if (open) {
          const url = await provider.resume(open);
          if (url || provider.fake) return Response.json({ url, fake: provider.fake });
          // That visit is over. What came of it may already settle this.
          await refresh(member, body.kind);
          const still = await must(as.rpc('may_start_check', { kind: body.kind }));
          if (still) return refuse(409, 'in_review');
        }
        await must(as.rpc('may_pay_for_check'));
        const place = await must(
          server.from('worker_profiles').select('state').eq('user_id', member).maybeSingle(),
        );
        const made = await provider.start(
          { id: member, email: user.email ?? '', state: place?.state ?? null },
          `${site}/checked`,
        );
        const used = await must(
          server.rpc('start_check', {
            member,
            kind: body.kind,
            ref: made.ref,
            ...(made.person ? { person: made.person } : {}),
          }),
        );
        const url = used === made.ref ? made.url : used ? await provider.resume(used) : null;
        return Response.json({ url, fake: provider.fake });
      }
      case 'refresh':
        await must(as.rpc('may_check'));
        await refresh(member, body.kind);
        return Response.json({});
      case 'fake': {
        if (!checks[body.kind].fake || !FAKE_OUTCOMES[body.kind][body.outcome]) {
          return refuse(404, 'not_found');
        }
        const ref = await must(server.rpc('my_open_check', { member, kind: body.kind }));
        if (!ref) return refuse(409, 'not_possible_now');
        await store.put(ref, 'check', {
          outcome: body.outcome,
          person: body.person ?? `${member}|1990-1-1`,
        });
        await refresh(member, body.kind);
        return Response.json({});
      }
      case 'prove': {
        const challenge = await must(server.rpc('take_challenge', { member }));
        if (!challenge) return refuse(409, 'not_possible_now');
        const { phone, platform } = body;
        const [known] = (await must(server.rpc('find_phone', { phone, member }))) ?? [];
        const proof = await phones.check(
          body,
          challenge,
          known?.key_id ? { ...known, used_count: Number(known.used_count) } : null,
        );
        await must(
          server.rpc('note_phone', {
            phone,
            member,
            platform,
            proved: proof !== null,
            ...(proof?.key ? { key: proof.key } : {}),
            ...(proof?.publicKey ? { public_key: proof.publicKey } : {}),
            ...(proof?.used ? { used: proof.used } : {}),
          }),
        );
        return Response.json({ proved: proof !== null });
      }
    }
  } catch (error) {
    return explain(body.do, error);
  }
});
