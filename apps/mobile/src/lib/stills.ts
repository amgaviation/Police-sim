import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { createVideoPlayer } from 'expo-video';

/** Pictures from a video, at the given seconds. */
export async function stillsOf(uri: string, seconds: number[]): Promise<string[]> {
  const player = createVideoPlayer(null);
  try {
    await player.replaceAsync(uri);
    const found = await player.generateThumbnailsAsync(seconds, {
      maxWidth: 1280,
      maxHeight: 1280,
    });
    if (found.length < seconds.length) throw new Error('not_a_video');
    return await Promise.all(
      found.map(async (picture) => {
        const image = await ImageManipulator.manipulate(picture).renderAsync();
        return (await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 })).uri;
      }),
    );
  } finally {
    player.release();
  }
}
