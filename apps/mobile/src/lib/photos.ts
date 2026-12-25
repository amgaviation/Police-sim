import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { randomUUID } from 'expo-crypto';
import * as Picker from 'expo-image-picker';
import { answerOf, backend } from './backend';
import { dropPicked, keepPhoto, keepVideo, photoUri, videoParts } from './photo-files';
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

function join(files: ArrayBuffer[]): ArrayBuffer {
  if (files.length === 1 && files[0]) return files[0];
  const whole = new Uint8Array(files.reduce((sum, f) => sum + f.byteLength, 0));
  let at = 0;
  for (const f of files) {
    whole.set(new Uint8Array(f), at);
    at += f.byteLength;
  }
  return whole.buffer;
}

export async function sendPhoto(id: string, job: string, kind: 'job' | 'before' | 'after') {
  const video = videoParts(id);
  const uri = photoUri(id);
  if (!uri) throw new Error('not_stored');
  const files = await Promise.all(
    (video ? [...video.stills, video.uri] : [uri]).map(async (from) =>
      (await fetch(from)).arrayBuffer(),
    ),
  );
  // A video travels behind its stills, whose sizes say where each one ends.
  const stills = files.slice(0, -1).map((f) => f.byteLength);
  const asked = new URLSearchParams({
    id,
    job,
    kind,
    ...(video ? { stills: stills.join(',') } : {}),
  }).toString();
  const result = await backend.functions.invoke(`photo?${asked}`, {
    body: join(files),
    headers: { 'content-type': video ? 'application/octet-stream' : 'image/jpeg' },
  });
  if (!result.error) return;
  const message = await answerOf(result.error);
  // Already there from an earlier try that lost its answer.
  if (message !== 'already_added') throw new Error(message || 'not_stored');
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
