import { identity, resolveProviders } from '@illdoit/shared';
import type { ExpoConfig } from 'expo/config';

// Fails the build when production is configured with a fake provider.
const { appEnv } = resolveProviders(process.env);

const config: ExpoConfig = {
  name: identity.name,
  slug: identity.slug,
  scheme: identity.scheme,
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: { bundleIdentifier: identity.bundleId, supportsTablet: false },
  android: { package: identity.bundleId },
  web: { output: 'single' },
  plugins: ['expo-router', 'expo-font', 'expo-splash-screen'],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: { appEnv },
};

export default config;
