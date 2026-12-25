import { identity, resolveBackend } from '@illdoit/shared';
import { loadReleaseConfig } from '@illdoit/shared/release';
import type { ExpoConfig } from 'expo/config';

// Stops an unsafe release build: see resolveReleaseConfig.
const { appEnv } = loadReleaseConfig(process.cwd());

const backend = resolveBackend(process.env, appEnv);

const config: ExpoConfig = {
  name: identity.name,
  slug: identity.slug,
  scheme: identity.scheme,
  version: '0.1.0',
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  ios: { bundleIdentifier: identity.bundleId, supportsTablet: false, usesAppleSignIn: true },
  android: { package: identity.bundleId },
  web: { output: 'single' },
  plugins: [
    ['expo-router', { asyncRoutes: false }],
    'expo-font',
    'expo-splash-screen',
    'expo-secure-store',
    'expo-apple-authentication',
    'expo-web-browser',
    [
      'expo-image-picker',
      {
        photosPermission: false,
        cameraPermission:
          'Take photos of a job, so people know what needs doing and what got done.',
        microphonePermission: false,
      },
    ],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: {
    appEnv,
    // Left out for the local backend: Expo turns a null here into an empty object.
    ...(backend ? { backend } : {}),
    apple: process.env['APPLE_SIGN_IN'] === 'on',
    google: process.env['GOOGLE_SIGN_IN'] === 'on',
  },
};

export default config;
