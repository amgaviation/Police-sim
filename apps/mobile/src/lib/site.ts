import { identity } from '@illdoit/shared';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { site } from './backend';

/** Opens a page of our website over the app. */
export const openSite = (page: string) => void WebBrowser.openBrowserAsync(site(page));

export const supportEmail = `support@${identity.domain}`;
/** Starts an email to our team. */
export const writeToSupport = () => void Linking.openURL(`mailto:${supportEmail}`);
