import * as Notifications from 'expo-notifications';
import { usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { screenFor } from './links';
import { registerPhone } from './notify';

/** The screen in front, so a message in an open chat doesn't also drop down over it. */
let here = '';
const linkOf = (notification: Notifications.Notification) => {
  const url = notification.request.content.data?.['url'];
  return typeof url === 'string' && url.startsWith('/') ? url : null;
};

Notifications.setNotificationHandler({
  handleNotification: (notification) => {
    const shown = linkOf(notification) !== here;
    return Promise.resolve({
      shouldShowBanner: shown,
      shouldShowList: shown,
      shouldPlaySound: shown,
      shouldSetBadge: false,
    });
  },
});

/** Opens the screen a tapped notification is about, also when the tap started the app. */
export function Notifier() {
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    here = path;
  }, [path]);
  const tapped = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!tapped) return;
    const link = linkOf(tapped.notification);
    Notifications.clearLastNotificationResponse();
    const screen = link ? screenFor(link) : null;
    if (screen) router.push(screen);
  }, [tapped, router]);
  useEffect(() => {
    // Apple and Google give a phone a new token now and then.
    const watch = Notifications.addPushTokenListener((token) => void registerPhone(token));
    return () => watch.remove();
  }, []);
  return null;
}
