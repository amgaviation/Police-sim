import { Directory, File, Paths } from 'expo-file-system';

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
export function dropPhoto(id: string): void {
  for (const kept of [...stills(id), video(id)]) if (kept.exists) kept.delete();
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
