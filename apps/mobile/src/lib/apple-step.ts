import AsyncStorage from '@react-native-async-storage/async-storage';
import { backend } from './backend';

/** Signing in with Apple has two parts, and the second one may never come: the app can be closed in between. */
const STARTED = 'apple-started';
let now = false;

export async function startApple() {
  now = true;
  await AsyncStorage.setItem(STARTED, 'yes');
}
export async function endApple() {
  await AsyncStorage.removeItem(STARTED);
  now = false;
}
/** True while the second part is missing. Left over from an earlier start, it signs them out, and they try again. */
export async function appleUnfinished(): Promise<boolean> {
  if (now) return true;
  if ((await AsyncStorage.getItem(STARTED)) === null) return false;
  await backend.auth.signOut({ scope: 'local' });
  await AsyncStorage.removeItem(STARTED);
  return true;
}
