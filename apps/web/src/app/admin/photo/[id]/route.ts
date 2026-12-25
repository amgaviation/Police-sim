import { staff } from '@/lib/backend';

/** Passes a job photo on to staff who may see it. Storage checks that, not this page. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const { data } = await (await staff()).storage.from('job-photos').download(id);
  if (!data) return new Response(null, { status: 404 });
  const type = ['image/jpeg', 'video/mp4'].find((t) => t === data.type);
  return new Response(data, {
    headers: {
      'content-type': type ?? 'application/octet-stream',
      'cache-control': 'private, no-store',
    },
  });
}
