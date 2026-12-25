import * as Location from 'expo-location';
import { ask } from './ask';

/** In a browser it works only while the page is open. */
let now: { job: string; stop: () => void } | null = null;

export async function stopSharing(): Promise<void> {
  const was = now;
  now = null;
  was?.stop();
  if (was) await ask('stop_spot', { job: was.job }).catch(() => undefined);
}
export const sharingFor = (): Promise<string | null> => Promise.resolve(now?.job ?? null);

export async function startSharing(job: string): Promise<void> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error('location_off');
  const watch = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.High, timeInterval: 5000 },
    ({ coords }) =>
      void ask('share_spot', { job, lat: coords.latitude, lon: coords.longitude }).then(
        (going) => (going ? undefined : stopSharing()),
        () => undefined,
      ),
  );
  now = { job, stop: () => watch.remove() };
}
