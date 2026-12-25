// A browser keeps photos only while the page is open.
const kept = new Map<string, string>();

export function keepPhoto(id: string, uri: string): Promise<void> {
  kept.set(id, uri);
  return Promise.resolve();
}
export const photoUri = (id: string): string | null => kept.get(id) ?? null;
export function dropPhoto(id: string): void {
  const uri = kept.get(id);
  if (uri?.startsWith('blob:')) URL.revokeObjectURL(uri);
  kept.delete(id);
}
export const dropAllPhotos = (): void => [...kept.keys()].forEach(dropPhoto);
export function dropPicked(uri: string): void {
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
}
