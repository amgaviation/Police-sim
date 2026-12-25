import { Directory, File, Paths } from 'expo-file-system';

// Photos waiting to be sent. The cache folder survives a restart, is never backed up, and belongs to this app alone.
const folder = () => new Directory(Paths.cache, 'waiting-photos');
const file = (id: string) => new File(folder(), `${id}.jpg`);

export async function keepPhoto(id: string, uri: string): Promise<void> {
  folder().create({ intermediates: true, idempotent: true });
  await new File(uri).move(file(id));
}
/** Null once it has been sent, or if the phone ran out of room and cleared it. */
export function photoUri(id: string): string | null {
  const kept = file(id);
  return kept.exists ? kept.uri : null;
}
export function dropPhoto(id: string): void {
  const kept = file(id);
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
