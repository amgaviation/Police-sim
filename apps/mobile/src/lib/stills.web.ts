/** Pictures from a video, at the given seconds. */
export async function stillsOf(uri: string, seconds: number[]): Promise<string[]> {
  const video = document.createElement('video');
  const next = (event: 'loadeddata' | 'seeked') =>
    new Promise<void>((done, fail) => {
      video.addEventListener(event, () => done(), { once: true });
      video.addEventListener('error', () => fail(new Error('not_a_video')), { once: true });
    });
  video.muted = true;
  const loaded = next('loadeddata');
  video.src = uri;
  await loaded;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = video.videoWidth * scale;
  canvas.height = video.videoHeight * scale;
  const stills: string[] = [];
  for (const second of seconds) {
    const there = next('seeked');
    video.currentTime = second;
    await there;
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => {
      canvas.toBlob(done, 'image/jpeg', 0.7);
    });
    if (!blob) throw new Error('not_a_video');
    stills.push(URL.createObjectURL(blob));
  }
  return stills;
}
