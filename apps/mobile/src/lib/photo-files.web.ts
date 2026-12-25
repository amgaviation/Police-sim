// A browser keeps photos only while the page is open.
const kept = new Map<string, { uri: string; video?: { uri: string; stills: string[] } }>();
const forget = (uri: string) => {
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
};

export function keepPhoto(id: string, uri: string): Promise<void> {
  kept.set(id, { uri });
  return Promise.resolve();
}
export async function keepVideo(id: string, uri: string, stills: string[]): Promise<void> {
  const copy = URL.createObjectURL(await (await fetch(uri)).blob());
  kept.set(id, { uri: stills[0] ?? '', video: { uri: copy, stills } });
}
export const photoUri = (id: string): string | null => kept.get(id)?.uri ?? null;
export const videoParts = (id: string) => kept.get(id)?.video ?? null;
export function dropPhoto(id: string): void {
  const found = kept.get(id);
  if (found) [found.uri, found.video?.uri ?? '', ...(found.video?.stills ?? [])].forEach(forget);
  kept.delete(id);
}
export const dropAllPhotos = (): void => [...kept.keys()].forEach(dropPhoto);
export const dropPicked = forget;
