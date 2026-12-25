import { identity, resolveBackend, resolveStoreKeys } from '@illdoit/shared';
import { loadReleaseConfig } from '@illdoit/shared/release';
import type { ExpoConfig } from 'expo/config';

// Stops an unsafe release build: see resolveReleaseConfig.
const release = loadReleaseConfig(process.cwd());
const { appEnv } = release;

const backend = resolveBackend(process.env, appEnv);
const { stripe, revenuecat, attestation } = resolveStoreKeys(process.env, release);

const config: ExpoConfig = {
  name: identity.name,
  slug: identity.slug,
  scheme: identity.scheme,
  version: '0.1.0',
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: identity.bundleId,
    supportsTablet: false,
    usesAppleSignIn: true,
    entitlements: {
      'com.apple.developer.devicecheck.appattest-environment':
        appEnv === 'production' ? 'production' : 'development',
    },
  },
  android: {
    package: identity.bundleId,
    // The camera app records, so ours never needs the microphone.
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  web: { output: 'single' },
  plugins: [
    ['expo-router', { asyncRoutes: false }],
    'expo-font',
    'expo-splash-screen',
    'expo-secure-store',
    'expo-apple-authentication',
    'expo-web-browser',
    'expo-sharing',
    [
      '@stripe/stripe-react-native',
      {
        merchantIdentifier: stripe?.merchant ?? `merchant.${identity.bundleId}`,
        enableGooglePay: true,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: false,
        cameraPermission:
          'Take photos and videos of a job, so people know what needs doing and what got done.',
        microphonePermission: 'Record sound with your videos of a job.',
      },
    ],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: {
    appEnv,
    // Left out for the local backend: Expo turns a null here into an empty object.
    ...(backend ? { backend } : {}),
    ...(stripe ? { stripe } : {}),
    ...(revenuecat ? { revenuecat } : {}),
    ...(attestation ? { attestation } : {}),
    apple: process.env['APPLE_SIGN_IN'] === 'on',
    google: process.env['GOOGLE_SIGN_IN'] === 'on',
  },
};

export default config;
