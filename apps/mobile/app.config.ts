import { identity } from '@illdoit/shared';
import { loadReleaseConfig } from '@illdoit/shared/release';
import type { ExpoConfig } from 'expo/config';

// Stops an unsafe release build: see resolveReleaseConfig.
const { appEnv } = loadReleaseConfig(process.cwd());

const config: ExpoConfig = {
  name: identity.name,
  slug: identity.slug,
  scheme: identity.scheme,
  version: '0.1.0',
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  ios: { bundleIdentifier: identity.bundleId, supportsTablet: false },
  android: { package: identity.bundleId },
  web: { output: 'single' },
  plugins: [['expo-router', { asyncRoutes: false }], 'expo-font', 'expo-splash-screen'],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: { appEnv },
};

export default config;
