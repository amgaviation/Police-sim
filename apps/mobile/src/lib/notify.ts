import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { ask } from './ask';
import { extra } from './backend';

/**
 * Whether this phone shows our notifications.
 * new: never asked. off: only the phone's settings can turn them on. none: this build can't.
 */
export type Standing = 'on' | 'new' | 'off' | 'none';

export async function standing(): Promise<Standing> {
  const now = await Notifications.getPermissionsAsync();
  return now.granted ? 'on' : now.canAskAgain ? 'new' : 'off';
}

/** Android asks nothing until there is a channel, and people can silence each one on its own. */
async function channels() {
  if (Platform.OS !== 'android') return;
  const { HIGH } = Notifications.AndroidImportance;
  await Notifications.setNotificationChannelAsync('jobs', { name: 'Jobs', importance: HIGH });
  await Notifications.setNotificationChannelAsync('messages', {
    name: 'Messages',
    importance: HIGH,
  });
}

/** Tells the server where to reach this phone, if notifications are on. Safe to repeat. */
export async function registerPhone(): Promise<void> {
  if (!extra.push) return;
  try {
    await channels();
    if ((await standing()) !== 'on') return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: extra.push.project });
    await ask('save_push_token', { push_token: data, platform: Platform.OS });
  } catch {
    // No signal, or the service is down. It is tried again the next time the app opens.
  }
}

/** Shows the phone's own question. */
export async function turnOn(): Promise<Standing> {
  await channels();
  await Notifications.requestPermissionsAsync();
  await registerPhone();
  return standing();
}
