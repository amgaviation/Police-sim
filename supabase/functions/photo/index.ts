// Takes a job photo or video, removes its hidden data, and stores the clean copy. The original is never written anywhere.
// A video comes with a few stills from it, in front of it in the same body: the picture check looks at those.
import { cleanJpeg } from '../../../packages/shared/src/server/jpeg.ts';
import { cleanVideo } from '../../../packages/shared/src/server/mp4.ts';
import { moderation, type Verdict } from '../../../packages/shared/src/server/moderation.ts';
import { env, memberFrom, must, providers, refuse, server, store } from '../_shared/server.ts';

const looker = moderation(providers, env, store);
// As much as the picture check takes.
const largest = 5 * 1024 * 1024;
const largestVideo = 50 * 1024 * 1024;

/** Reads no more than the limit, whatever the caller says the size is. */
async function read(request: Request, most: number): Promise<Uint8Array | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of request.body ?? []) {
    size += part.length;
    if (size > most) return null;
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

/** Cuts the body into its stills and its video. Null when the sizes given do not fit. */
function parts(body: Uint8Array, sizes: number[]) {
  const stills: Uint8Array[] = [];
  let at = 0;
  for (const size of sizes) {
    if (!Number.isInteger(size) || size <= 0 || size > largest) return null;
    stills.push(body.subarray(at, (at += size)));
  }
  return at < body.length ? { stills, video: body.subarray(at) } : null;
}

const keepFile = async (name: string, bytes: Uint8Array<ArrayBuffer>, contentType: string) => {
  // Written again if an earlier try stopped before the row was finished.
  const { error } = await server.storage
    .from('job-photos')
    .upload(name, bytes, { contentType, upsert: true });
  return !error;
};

Deno.serve(async (request) => {
  const asked = new URL(request.url).searchParams;
  const [id, job, kind] = [asked.get('id'), asked.get('job'), asked.get('kind')];
  if (request.method !== 'POST' || !id || !job || !kind) return refuse(400, 'bad_request');
  const sizes = asked.get('stills')?.split(',').map(Number);
  // Fewer would leave most of it unseen, and each one costs money to check.
  if (sizes && (sizes.length < 3 || sizes.length > 6)) return refuse(400, 'bad_request');
  const body = await read(request, sizes ? largestVideo : largest);
  if (!body) return refuse(413, sizes ? 'video_too_large' : 'too_large');

  const sent = sizes ? parts(body, sizes) : { stills: [body], video: null };
  if (!sent) return refuse(400, 'bad_request');
  const pictures = sent.stills.map(cleanJpeg).filter((p) => p !== null);
  const [first] = pictures;
  if (!first || pictures.length < sent.stills.length) return refuse(415, 'not_a_photo');
  const video = sent.video && cleanVideo(sent.video);
  if (sent.video) {
    if (!video) return refuse(415, 'not_a_video');
    const limit = (
      await must(server.from('settings').select('value').eq('key', 'video_seconds'))
    )?.[0];
    // Phones cut a little late.
    if (video.seconds > Number(limit?.value) + 1) return refuse(422, 'video_too_long');
  }

  // Asked as the member, so the database decides whether they may add it.
  const allowed = await memberFrom(request).rpc('add_photo', {
    new_id: id,
    job,
    kind,
    is_video: Boolean(video),
  });
  if (allowed.error) {
    return refuse(allowed.error.code === 'P0001' ? 409 : 403, allowed.error.message);
  }
  const name = id.toLowerCase();
  let seen: Verdict[];
  try {
    seen = await Promise.all(pictures.map((picture) => looker.look(picture, name)));
  } catch (error) {
    // Nobody sees a picture that was not checked. The phone tries again.
    console.error('A picture was not checked:', error);
    return refuse(503, 'not_checked');
  }
  const bad = seen.find((s) => s.verdict === 'refuse');
  if (bad) {
    await must(server.rpc('refuse_photo', { photo: id, why: bad.why ?? '' }));
    return refuse(422, 'photo_refused');
  }
  const claim = (await server.rpc('claim_photo', { photo: id })).data;
  // Another try is storing it right now.
  if (!claim) return refuse(503, 'not_checked');
  const stored = video
    ? (await keepFile(name, video.file, 'video/mp4')) &&
      (await keepFile(`${name}-still`, first, 'image/jpeg'))
    : await keepFile(name, first, 'image/jpeg');
  if (!stored) return refuse(500, 'not_stored');
  const odd = seen.find((s) => s.verdict === 'hold');
  const done = await server.rpc('finish_photo', {
    photo: id,
    claim,
    ...(odd ? { why: odd.why ?? 'Unknown' } : {}),
  });
  if (done.error) return refuse(500, 'not_stored');
  return Response.json({ id, held: done.data });
});
