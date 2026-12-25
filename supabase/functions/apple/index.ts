// Keeps what is needed to end someone's Sign in with Apple, right after they used it. Called by the app as the member.
import { appleLink } from '../../../packages/shared/src/server/apple.ts';
import { env, must, refuse, server, whoAsks } from '../_shared/server.ts';

const apple = appleLink(env);

Deno.serve(async (request) => {
  const member = await whoAsks(request);
  if (!member) return refuse(401, 'sign_in_required');
  const { code } = (await request.json().catch(() => ({}))) as { code?: unknown };
  if (request.method !== 'POST' || typeof code !== 'string' || code.length > 2000) {
    return refuse(400, 'bad_request');
  }
  if (!apple) return refuse(503, 'provider_problem');
  try {
    await must(server.rpc('keep_apple', { member: member.id, token: await apple.token(code) }));
    return Response.json({ done: true });
  } catch (error) {
    console.error(`Apple link: ${error instanceof Error ? error.message : 'Unknown problem'}`);
    return refuse(502, 'provider_problem');
  }
});
