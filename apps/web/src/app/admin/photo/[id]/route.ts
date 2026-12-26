import { staff } from '@/lib/backend';

/** Passes a job photo or video on to staff who may see it. Storage checks that, not this page. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const { data } = await (await staff()).storage.from('job-photos').createSignedUrl(id, 60);
  if (!data) return new Response(null, { status: 404 });
  // Safari plays a video only when it can ask for it in pieces.
  const range = request.headers.get('range');
  const file = await fetch(data.signedUrl, {
    cache: 'no-store',
    ...(range && /^bytes=\d*-\d*$/.test(range) ? { headers: { range } } : {}),
  });
  if (!file.ok) return new Response(null, { status: file.status === 416 ? 416 : 404 });
  const type = ['image/jpeg', 'video/mp4'].find((t) => t === file.headers.get('content-type'));
  const headers = new Headers({
    'content-type': type ?? 'application/octet-stream',
    'cache-control': 'private, no-store',
    'accept-ranges': 'bytes',
  });
  for (const name of ['content-length', 'content-range']) {
    const value = file.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(file.body, { status: file.status, headers });
}
