import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import * as Picker from 'expo-image-picker';
import { backend } from './backend';
import { dropPicked, keepPhoto, photoUri } from './photo-files';

/** Longest side in pixels: enough to see a leak, small enough for a weak signal. */
const longest = 2000;

/** Redraws the photo smaller, which also turns it upright. The server removes any hidden data left. */
async function shrink({ uri, width, height }: Picker.ImagePickerAsset): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > longest) {
    // One side only: a null for the other breaks the browser version.
    context.resize(width >= height ? { width: longest } : { height: longest });
  }
  const image = await context.renderAsync();
  return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri;
}

/** Makes our own copies of the photos someone takes or picks, and gives their IDs. Throws `camera_off` when the camera is not allowed. */
export async function pickPhotos(from: 'camera' | 'library', room: number): Promise<string[]> {
  if (from === 'camera' && !(await Picker.requestCameraPermissionsAsync()).granted) {
    throw new Error('camera_off');
  }
  const picked =
    from === 'camera'
      ? await Picker.launchCameraAsync({ mediaTypes: ['images'], exif: false })
      : await Picker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          selectionLimit: room,
          exif: false,
        });
  if (picked.canceled) return [];
  const local: string[] = [];
  for (const asset of picked.assets) {
    if (local.length < room) {
      const id = randomUUID();
      await keepPhoto(id, await shrink(asset));
      local.push(id);
    }
    dropPicked(asset.uri);
  }
  return local;
}

export async function sendPhoto(id: string, job: string, kind: 'job' | 'before' | 'after') {
  const uri = photoUri(id);
  if (!uri) throw new Error('not_stored');
  const body = await (await fetch(uri)).arrayBuffer();
  const asked = new URLSearchParams({ id, job, kind }).toString();
  const result = await backend.functions.invoke(`photo?${asked}`, {
    body,
    headers: { 'content-type': 'image/jpeg' },
  });
  if (!result.error) return;
  const answer = (result.error as { context?: unknown }).context;
  if (answer instanceof Response) {
    const { message } = (await answer.json().catch(() => ({}))) as { message?: string };
    // Already there from an earlier try that lost its answer.
    if (message === 'already_added') return;
    throw new Error(message ?? 'not_stored');
  }
  throw new Error('network request failed');
}

/** Links to private photos, good for an hour. */
export async function photoLinks(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const { data, error } = await backend.storage.from('job-photos').createSignedUrls(ids, 3600);
  if (error) throw error;
  return Object.fromEntries(
    data.flatMap((d) => (d.path && d.signedUrl ? [[d.path, d.signedUrl]] : [])),
  );
}
