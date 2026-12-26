import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import * as Picker from 'expo-image-picker';
import { answerOf, backend, key, url } from './backend';
import { dropPicked, keepPhoto, keepVideo, photoUri, sendVideo, videoParts } from './photo-files';
import { stillsOf } from './stills';

/** Longest side in pixels: enough to see a leak, small enough for a weak signal. */
const longest = 2000;
/** Seconds of video, and the most bytes a server takes. The server has the last word on both. */
const longestVideo = 30;
const largestVideo = 50 * 1024 * 1024;
/**
 * Makes iPhone videos small and playable everywhere, and spares people a question about their whole library.
 * Apple has deprecated the setting, but Expo offers no other yet.
 */
const smaller = { videoExportPreset: Picker.VideoExportPreset.H264_1280x720 };
/** How far into a video its stills are taken. The first is the one people see before it plays. */
const moments = [0.05, 0.35, 0.65, 0.95];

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

async function keep(asset: Picker.ImagePickerAsset): Promise<string> {
  const id = randomUUID();
  if (asset.type !== 'video') {
    await keepPhoto(id, await shrink(asset));
    return id;
  }
  const seconds = (asset.duration ?? 0) / 1000;
  if (seconds > longestVideo + 1) throw new Error('video_too_long');
  if ((asset.fileSize ?? 0) > largestVideo) throw new Error('video_too_large');
  await keepVideo(
    id,
    asset.uri,
    await stillsOf(
      asset.uri,
      moments.map((m) => m * seconds),
    ),
  );
  return id;
}

/** Makes our own copies of what someone takes or picks, and gives their IDs. Throws `camera_off` when the camera is not allowed. */
export async function pickPhotos(
  from: 'camera' | 'video' | 'library',
  room: number,
): Promise<string[]> {
  if (from !== 'library' && !(await Picker.requestCameraPermissionsAsync()).granted) {
    throw new Error('camera_off');
  }
  const picked =
    from !== 'library'
      ? await Picker.launchCameraAsync({
          mediaTypes: [from === 'video' ? 'videos' : 'images'],
          exif: false,
          videoMaxDuration: longestVideo,
          ...smaller,
        })
      : await Picker.launchImageLibraryAsync({
          mediaTypes: ['images', 'videos'],
          ...smaller,
          allowsMultipleSelection: true,
          selectionLimit: room,
          exif: false,
        });
  if (picked.canceled) return [];
  const local: string[] = [];
  let problem: unknown;
  for (const asset of picked.assets) {
    try {
      if (local.length < room) local.push(await keep(asset));
    } catch (error) {
      problem = error;
    }
    dropPicked(asset.uri);
  }
  // One bad file does not cost someone the good ones.
  if (local.length === 0 && problem) throw problem as Error;
  return local;
}

export async function sendPhoto(id: string, job: string, kind: 'job' | 'before' | 'after') {
  const uri = photoUri(id);
  if (!uri) throw new Error('not_stored');
  const message = videoParts(id)
    ? await sendWhole(id, { id, job, kind })
    : await sendOne(uri, { id, job, kind });
  // Already there from an earlier try that lost its answer.
  if (message !== null && message !== 'already_added') throw new Error(message || 'not_stored');
}
/** Null when it arrived, or why it did not. */
async function sendOne(uri: string, asked: Record<string, string>): Promise<string | null> {
  const result = await backend.functions.invoke<unknown>(
    `photo?${new URLSearchParams(asked).toString()}`,
    {
      body: await (await fetch(uri)).arrayBuffer(),
      headers: { 'content-type': 'image/jpeg' },
    },
  );
  return result.error ? answerOf(result.error) : null;
}
async function sendWhole(id: string, asked: Record<string, string>): Promise<string | null> {
  const { data } = await backend.auth.getSession();
  const { status, body } = await sendVideo(id, (sizes) => ({
    url: `${url}/functions/v1/photo?${new URLSearchParams({ ...asked, stills: sizes.join() }).toString()}`,
    headers: {
      apikey: key,
      authorization: `Bearer ${data.session?.access_token ?? ''}`,
      'content-type': 'application/octet-stream',
    },
  }));
  if (status >= 200 && status < 300) return null;
  try {
    return (JSON.parse(body) as { message?: string }).message ?? '';
  } catch {
    return '';
  }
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
