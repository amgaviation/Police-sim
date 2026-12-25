import { Directory, File, FileMode, Paths } from 'expo-file-system';

// Photos and videos waiting to be sent. The cache folder survives a restart, is never backed up, and belongs to this app alone.
const folder = () => new Directory(Paths.cache, 'waiting-photos');
const file = (id: string) => new File(folder(), `${id}.jpg`);
/** A video's stills are named after it. The first is also its picture. */
const video = (id: string) => new File(folder(), `${id}.mp4`);
const still = (id: string, n: number) => (n === 0 ? file(id) : file(`${id}-${n}`));
const stills = (id: string) => [0, 1, 2, 3, 4, 5].map((n) => still(id, n)).filter((f) => f.exists);

export async function keepPhoto(id: string, uri: string): Promise<void> {
  folder().create({ intermediates: true, idempotent: true });
  await new File(uri).move(file(id));
}
export async function keepVideo(id: string, uri: string, pictures: string[]): Promise<void> {
  folder().create({ intermediates: true, idempotent: true });
  for (const [n, picture] of pictures.entries()) await new File(picture).move(still(id, n));
  await new File(uri).copy(video(id));
}
/** Null once it has been sent, or if the phone ran out of room and cleared it. */
export function photoUri(id: string): string | null {
  const kept = file(id);
  return kept.exists ? kept.uri : null;
}
export function videoParts(id: string): { uri: string; stills: string[] } | null {
  const kept = video(id);
  return kept.exists ? { uri: kept.uri, stills: stills(id).map((f) => f.uri) } : null;
}
/** The most of a video that is ever in memory at once. */
const chunk = 1024 * 1024;
/**
 * Sends a video behind its stills in one body, straight from disk. A phone short on memory would otherwise close the app halfway.
 * `ask` gets the stills' sizes, which say where each one ends, and gives where to send it.
 */
export async function sendVideo(
  id: string,
  ask: (sizes: number[]) => { url: string; headers: Record<string, string> },
): Promise<{ status: number; body: string }> {
  const pictures = stills(id);
  const whole = new File(folder(), `${id}.send`);
  if (whole.exists) whole.delete();
  whole.create();
  const to = whole.open(FileMode.ReadWrite);
  try {
    for (const part of [...pictures, video(id)]) {
      const from = part.open(FileMode.ReadOnly);
      try {
        for (;;) {
          const bytes = await from.readBytes(chunk);
          if (bytes.byteLength === 0) break;
          await to.writeBytes(bytes);
          if (bytes.byteLength < chunk) break;
        }
      } finally {
        from.close();
      }
    }
  } finally {
    to.close();
  }
  try {
    const { url, headers } = ask(pictures.map((f) => f.size));
    return await whole.upload(url, {
      headers,
      mimeType: 'application/octet-stream',
      sessionType: 'foreground',
    });
  } finally {
    if (whole.exists) whole.delete();
  }
}
export function dropPhoto(id: string): void {
  for (const kept of [...stills(id), video(id), new File(folder(), `${id}.send`)])
    if (kept.exists) kept.delete();
}
export function dropAllPhotos(): void {
  if (folder().exists) folder().delete();
}
/** Deletes the picker's own copy, which still holds where the photo was taken. The photo library is never touched. */
export function dropPicked(uri: string): void {
  if (!uri.startsWith(Paths.cache.uri)) return;
  const picked = new File(uri);
  if (picked.exists) picked.delete();
}
