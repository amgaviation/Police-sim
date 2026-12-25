import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { ask } from './ask';

/**
 * Shows a customer how far away their worker is, while the worker drives.
 * It has to be set up here, outside any screen, because the phone may run it while the app is in the background.
 */
const TASK = 'on-my-way';
/** The job it is for. Only its ID is written down. */
const JOB = 'arriving';

interface Moved {
  locations: Location.LocationObject[];
}
TaskManager.defineTask<Moved>(TASK, async ({ data, error }) => {
  const job = await AsyncStorage.getItem(JOB);
  const spot = error ? undefined : data.locations.at(-1);
  if (!job) return stopSharing();
  if (!spot) return;
  const { latitude: lat, longitude: lon } = spot.coords;
  // The server says when to stop: they arrived, or the job is off. Lost signal is not a reason.
  const going = await ask('share_spot', { job, lat, lon }).catch(
    // An answer that says no, such as after signing out, ends it. No answer at all does not.
    (problem: unknown) => !(problem as { code?: string }).code,
  );
  if (!going) await stopSharing();
});

export async function stopSharing(): Promise<void> {
  const job = await AsyncStorage.getItem(JOB);
  await AsyncStorage.removeItem(JOB);
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) {
    await Location.stopLocationUpdatesAsync(TASK);
  }
  if (job) await ask('stop_spot', { job }).catch(() => undefined);
}

export const sharingFor = (): Promise<string | null> => AsyncStorage.getItem(JOB);

/** Asks for the location the first time, then keeps going until they arrive or stop it. */
export async function startSharing(job: string): Promise<void> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error('location_off');
  await AsyncStorage.setItem(JOB, job);
  await begin().catch(async (error: unknown) => {
    await AsyncStorage.removeItem(JOB);
    throw error;
  });
}
const begin = () =>
  Location.startLocationUpdatesAsync(TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 15_000,
    distanceInterval: 50,
    activityType: Location.ActivityType.AutomotiveNavigation,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Your customer can see how far you are',
      notificationBody: 'It stops when you start the job.',
      notificationColor: '#08734A',
      killServiceOnDestroy: true,
    },
  });
