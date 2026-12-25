// Turns a store reviewer's fixed code into an ordinary one, while REVIEW_SIGN_IN is set. See docs/LAUNCH.md.
import { identity } from '../../../packages/shared/src/identity.ts';
import { isReviewer } from '../../../packages/shared/src/server/review.ts';
import { env, refuse, server } from '../_shared/server.ts';

Deno.serve(async (request) => {
  if (!env.REVIEW_SIGN_IN || request.method !== 'POST') return refuse(404, 'not_found');
  const { email, code } = (await request.json().catch(() => ({}))) as {
    email?: unknown;
    code?: unknown;
  };
  if (typeof email !== 'string' || typeof code !== 'string') return refuse(400, 'bad_request');
  // Counted before looking, so guessing stops whoever is asked for.
  const { data: may } = await server.rpc('review_try');
  if (!may) return refuse(429, 'too_many');
  if (!isReviewer(env, identity.domain, email, code)) return refuse(403, 'otp_expired');
  const { data, error } = await server.auth.admin.generateLink({ type: 'magiclink', email });
  if (error) {
    console.error('Review sign-in:', error.message);
    return refuse(502, 'provider_problem');
  }
  return Response.json({ token: data.properties.email_otp });
});
