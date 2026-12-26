import { identity, palettes, resolveBackend, resolveStoreKeys } from '@illdoit/shared';
import { loadReleaseConfig } from '@illdoit/shared/release';
import type { ExpoConfig } from 'expo/config';
import { withAppBuildGradle, withInfoPlist, type ConfigPlugin } from 'expo/config-plugins';

// Stops an unsafe release build: see resolveReleaseConfig.
const release = loadReleaseConfig(process.cwd());
const { appEnv } = release;
const env: Readonly<Record<string, string | undefined>> = process.env;
const easProject = env['EAS_PROJECT_ID'];

const backend = resolveBackend(process.env, appEnv);
const { stripe, revenuecat, attestation, push, maps } = resolveStoreKeys(process.env, release);

/** A library asks for background refresh too. We never use it, and Apple turns away apps that ask for more than they need. */
const onlyLocationInBackground: ConfigPlugin = (c) =>
  withInfoPlist(c, (found) => {
    found.modResults.UIBackgroundModes = ['location'];
    return found;
  });

/**
 * Android's release check wants every optional part of every library, and one of Stripe's (adding issued cards to Google Pay)
 * is only given to card issuers. Our own checks run in CI.
 */
const noLintInReleases: ConfigPlugin = (c) =>
  withAppBuildGradle(c, (found) => {
    found.modResults.contents += '\nandroid { lint { checkReleaseBuilds false } }\n';
    return found;
  });

const config: ExpoConfig = {
  name: identity.name,
  slug: identity.slug,
  scheme: identity.scheme,
  version: '1.0.0',
  icon: './assets/icon.png',
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: identity.bundleId,
    supportsTablet: false,
    icon: {
      light: './assets/icon.png',
      dark: './assets/icon-dark.png',
      tinted: './assets/icon-tinted.png',
    },
    // Invite links open the app. The website vouches for it: apps/web/src/app/.well-known.
    associatedDomains: [`applinks:${identity.domain}`],
    // Only what Apple's own systems provide: https, the Keychain, and CryptoKit.
    config: { usesNonExemptEncryption: false },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
          NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
          NSPrivacyAccessedAPITypeReasons: ['C617.1', '0A2A.1', '3B52.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
          NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
          NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'],
        },
      ],
    },
    usesAppleSignIn: true,
    entitlements: {
      'com.apple.developer.devicecheck.appattest-environment':
        appEnv === 'production' ? 'production' : 'development',
    },
  },
  android: {
    package: identity.bundleId,
    // What the app keeps for places with no signal stays on this phone.
    allowBackup: false,
    ...(push ? { googleServicesFile: push.firebase } : {}),
    adaptiveIcon: {
      foregroundImage: './assets/android-front.png',
      backgroundImage: './assets/android-back.png',
      monochromeImage: './assets/android-front.png',
    },
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: identity.domain, pathPrefix: '/join/' }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    // The camera app records, so ours never needs the microphone.
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      // Development builds draw their menu over the app.
      ...(appEnv === 'development' ? [] : ['android.permission.SYSTEM_ALERT_WINDOW']),
    ],
  },
  web: { output: 'single' },
  plugins: [
    ['expo-router', { asyncRoutes: false }],
    'expo-font',
    [
      'expo-build-properties',
      {
        android: {
          extraProguardRules: [
            // The same missing part of Stripe's as in noLintInReleases. Nothing of ours calls it.
            '-dontwarn com.stripe.android.pushProvisioning.**',
            // Release builds drop the constructor Android's job scheduler starts its database with, and the app closes at once.
            '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
          ].join('\n'),
        },
      },
    ],
    [
      'expo-notifications',
      { icon: './assets/notice.png', color: palettes.light.accent, defaultChannel: 'jobs' },
    ],
    [
      'expo-location',
      {
        // Asked for only when a worker chooses to show a customer how far away they are.
        // "While using the app" is enough: sharing starts in the app and goes on while they drive.
        locationWhenInUsePermission:
          'Show your customer how far away you are, from when you set out until you arrive.',
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        locationFullAccuracyPermission: false,
        motionUsagePermission: false,
        isIosBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    ['react-native-maps', maps ? { androidGoogleMapsApiKey: maps.androidKey } : {}],
    [
      'expo-splash-screen',
      {
        backgroundColor: palettes.light.bg,
        image: './assets/splash.png',
        imageWidth: 160,
        dark: { backgroundColor: palettes.dark.bg, image: './assets/splash-dark.png' },
      },
    ],
    ['expo-secure-store', { faceIDPermission: false }],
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
    ...(push ? { push: { project: push.project } } : {}),
    ...(easProject ? { eas: { projectId: easProject } } : {}),
    ...(maps ? { androidMap: true } : {}),
    ...(release.providers.captcha === 'turnstile' ? { captcha: true } : {}),
    apple: process.env['APPLE_SIGN_IN'] === 'on',
    google: process.env['GOOGLE_SIGN_IN'] === 'on',
  },
};

export default noLintInReleases(onlyLocationInBackground(config));
