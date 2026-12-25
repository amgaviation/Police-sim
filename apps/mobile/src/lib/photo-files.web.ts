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
export async function sendVideo(
  id: string,
  ask: (sizes: number[]) => { url: string; headers: Record<string, string> },
): Promise<{ status: number; body: string }> {
  const found = kept.get(id)?.video;
  if (!found) throw new Error('not_stored');
  const parts = await Promise.all(
    [...found.stills, found.uri].map(async (uri) => (await fetch(uri)).blob()),
  );
  const { url, headers } = ask(parts.slice(0, -1).map((p) => p.size));
  const answer = await fetch(url, { method: 'POST', headers, body: new Blob(parts) });
  return { status: answer.status, body: await answer.text() };
}
export function dropPhoto(id: string): void {
  const found = kept.get(id);
  if (found) [found.uri, found.video?.uri ?? '', ...(found.video?.stills ?? [])].forEach(forget);
  kept.delete(id);
}
export const dropAllPhotos = (): void => [...kept.keys()].forEach(dropPhoto);
export const dropPicked = forget;
