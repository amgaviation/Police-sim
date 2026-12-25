import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { ask } from './ask';
import { extra } from './backend';
import { signedOut } from './changes';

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

/** What the server already knows, so nothing is asked twice. */
let saved = '';
signedOut.on(() => {
  saved = '';
  // They carry names, and the next person here is someone else.
  void Notifications.dismissAllNotificationsAsync().catch(() => undefined);
});

/**
 * Tells the server where to reach this phone, if notifications are on. Safe to repeat.
 * `device` is a new token Apple or Google just gave us. Asking for one again here would announce it again, forever.
 */
export async function registerPhone(device?: Notifications.DevicePushToken): Promise<void> {
  if (!extra.push || (saved && !device)) return;
  try {
    await channels();
    if ((await standing()) !== 'on') return;
    const { data } = await Notifications.getExpoPushTokenAsync({
      projectId: extra.push.project,
      ...(device ? { devicePushToken: device } : {}),
    });
    if (data === saved) return;
    await ask('save_push_token', { push_token: data, platform: Platform.OS });
    saved = data;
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
