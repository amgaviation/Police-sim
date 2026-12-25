// Takes a job photo, removes its hidden data, and stores the clean copy. The original is never written anywhere.
import { cleanJpeg } from '../../../packages/shared/src/server/jpeg.ts';
import { moderation } from '../../../packages/shared/src/server/moderation.ts';
import { env, memberFrom, must, providers, refuse, server, store } from '../_shared/server.ts';

const looker = moderation(providers, env, store);
// As much as the picture check takes.
const largest = 5 * 1024 * 1024;

/** Reads no more than the limit, whatever the caller says the size is. */
async function read(request: Request): Promise<Uint8Array | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of request.body ?? []) {
    size += part.length;
    if (size > largest) return null;
    parts.push(part);
  }
  const whole = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

Deno.serve(async (request) => {
  const asked = new URL(request.url).searchParams;
  const [id, job, kind] = [asked.get('id'), asked.get('job'), asked.get('kind')];
  if (request.method !== 'POST' || !id || !job || !kind) return refuse(400, 'bad_request');
  const file = await read(request);
  if (!file) return refuse(413, 'too_large');
  const clean = cleanJpeg(file);
  if (!clean) return refuse(415, 'not_a_photo');

  // Asked as the member, so the database decides whether they may add it.
  const member = memberFrom(request);
  const allowed = await member.rpc('add_photo', { new_id: id, job, kind });
  if (allowed.error) {
    return refuse(allowed.error.code === 'P0001' ? 409 : 403, allowed.error.message);
  }
  let seen;
  try {
    seen = await looker.look(clean, id.toLowerCase());
  } catch (error) {
    // Nobody sees a picture that was not checked. The phone tries again.
    console.error('A picture was not checked:', error);
    return refuse(503, 'not_checked');
  }
  if (seen.verdict === 'refuse') {
    await must(server.rpc('refuse_photo', { photo: id, why: seen.why ?? '' }));
    return refuse(422, 'photo_refused');
  }
  // Written again if an earlier try stopped before the row was finished.
  const stored = await server.storage
    .from('job-photos')
    .upload(id.toLowerCase(), clean, { contentType: 'image/jpeg', upsert: true });
  if (stored.error) return refuse(500, 'not_stored');
  const done = await server.rpc('finish_photo', {
    photo: id,
    ...(seen.verdict === 'hold' ? { why: seen.why ?? 'Unknown' } : {}),
  });
  if (done.error) return refuse(500, 'not_stored');
  return Response.json({ id, held: seen.verdict === 'hold' });
});
