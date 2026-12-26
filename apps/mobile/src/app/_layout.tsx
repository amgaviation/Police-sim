import { radius } from '@illdoit/shared';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Gabarito_700Bold } from '@expo-google-fonts/gabarito/700Bold';
import { useFonts } from 'expo-font';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  type ErrorBoundaryProps,
} from 'expo-router';
import { enableAppSwitcherProtectionAsync } from 'expo-screen-capture';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import X from 'lucide-react-native/icons/x';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { forget, openPocket } from '@/lib/kept';
import { Live } from '@/lib/live';
import { Notifier } from '@/lib/notifier';
import { SavedProvider } from '@/lib/saved';
import { SessionProvider, useSession } from '@/lib/session';
import { Broken, Unreachable } from '@/screens/unreachable';
import { IconButton } from '@/ui/controls';
import { PreviewTextScale, useTheme } from '@/ui/theme';

/** A link straight to a screen still gets a way back to the tabs. */
export const unstable_settings = { anchor: '(tabs)' };

void SplashScreen.preventAutoHideAsync();

/** Development only: ?scale=2 in a browser shows the app at 200% text. */
const previewScale =
  __DEV__ && Platform.OS === 'web'
    ? Number(new URLSearchParams(window.location.search).get('scale') ?? 1)
    : 1;

/** Signed in, no signal, and nothing kept from last time: one honest screen, and not a dozen that ask them to sign in. */
function Reached({ children }: { children: ReactNode }) {
  return useSession().session.state === 'unreachable' ? <Unreachable /> : children;
}

/** iPhones show no way back on a sheet, and pulling it down is not something everyone can do. Android has its back button. */
const sheet: NonNullable<ComponentProps<typeof Stack.Screen>['options']> = {
  title: '',
  presentation: 'modal',
  ...(Platform.OS === 'ios' ? { headerLeft: () => <CloseSheet /> } : {}),
};
function CloseSheet() {
  const router = useRouter();
  return (
    <IconButton
      icon={X}
      label="Close"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}

/** Shown in place of a screen that could not be drawn. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <Broken
      retry={() => {
        // What the phone remembered may be what broke it. The server has it all.
        forget();
        void retry();
      }}
    />
  );
}

export default function RootLayout() {
  const theme = useTheme();
  const [ready, failed] = useFonts({ Figtree_500Medium, Figtree_700Bold, Gabarito_700Bold });
  // A font that fails to load falls back to the system face. The app still opens.
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    void openPocket().finally(() => setOpened(true));
  }, []);
  const show = opened && (ready || failed !== null);
  useEffect(() => {
    if (show) SplashScreen.hide();
  }, [show]);
  useEffect(() => {
    // Addresses and messages stay out of the picture iPhones keep for the app switcher.
    if (Platform.OS === 'ios') void enableAppSwitcherProtectionAsync(0.9).catch(() => undefined);
  }, []);
  if (!show) return null;

  // Without this the system draws headers and tabs in light style even in dark mode.
  const base = theme.dark ? DarkTheme : DefaultTheme;
  const navigation = {
    ...base,
    colors: {
      ...base.colors,
      primary: theme.accent,
      background: theme.bg,
      card: theme.raised,
      text: theme.ink,
      border: theme.line,
    },
  };

  return (
    <ThemeProvider value={navigation}>
      <SessionProvider>
        <SavedProvider>
          <Live />
          <Notifier />
          <PreviewTextScale value={previewScale}>
            <StatusBar style="auto" />
            <Reached>
              <Stack
                screenOptions={{
                  headerTintColor: theme.ink,
                  headerStyle: { backgroundColor: theme.bg },
                  headerShadowVisible: false,
                  headerBackButtonDisplayMode: 'minimal',
                  contentStyle: { backgroundColor: theme.bg },
                  title: '',
                }}
              >
                <Stack.Screen name="(tabs)" options={{ title: 'Block', headerShown: false }} />
                <Stack.Screen
                  name="accept/[offer]"
                  options={{
                    title: '',
                    presentation: 'formSheet',
                    headerShown: false,
                    sheetAllowedDetents: [0.7, 1],
                    sheetGrabberVisible: true,
                    sheetCornerRadius: radius.sheet,
                    contentStyle: { backgroundColor: theme.raised },
                  }}
                />
                <Stack.Screen name="card" options={sheet} />
                <Stack.Screen name="cards" options={sheet} />
                <Stack.Screen name="sign-in" options={sheet} />
                <Stack.Screen name="phone" options={sheet} />
                <Stack.Screen name="email" options={sheet} />
                <Stack.Screen name="look/[job]" options={sheet} />
                <Stack.Screen name="report" options={sheet} />
                <Stack.Screen name="delete" options={sheet} />
                <Stack.Screen name="work/agreement" options={sheet} />
                <Stack.Screen name="dev/components" options={{ title: 'Components' }} />
              </Stack>
            </Reached>
          </PreviewTextScale>
        </SavedProvider>
      </SessionProvider>
    </ThemeProvider>
  );
}
