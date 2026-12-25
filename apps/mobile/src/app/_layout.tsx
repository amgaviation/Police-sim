import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { Gabarito_700Bold } from '@expo-google-fonts/gabarito/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { PreviewTextScale, useTheme } from '@/ui/theme';

/** A link straight to a screen still gets a way back to the tabs. */
export const unstable_settings = { anchor: '(tabs)' };

void SplashScreen.preventAutoHideAsync();

/** Development only: ?scale=2 in a browser shows the app at 200% text. */
const previewScale =
  __DEV__ && Platform.OS === 'web'
    ? Number(new URLSearchParams(window.location.search).get('scale') ?? 1)
    : 1;

export default function RootLayout() {
  const theme = useTheme();
  const [ready, failed] = useFonts({ Figtree_500Medium, Figtree_700Bold, Gabarito_700Bold });
  // A font that fails to load falls back to the system face. The app still opens.
  const show = ready || failed !== null;
  useEffect(() => {
    if (show) SplashScreen.hide();
  }, [show]);
  if (!show) return null;

  return (
    <PreviewTextScale value={previewScale}>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerTintColor: theme.ink,
          headerStyle: { backgroundColor: theme.bg },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: theme.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ title: 'Block', headerShown: false }} />
        <Stack.Screen name="post" options={{ title: 'Mowing' }} />
        <Stack.Screen
          name="worker/[id]"
          options={{
            title: '',
            headerTransparent: true,
            headerStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen name="dev/components" options={{ title: 'Components' }} />
      </Stack>
    </PreviewTextScale>
  );
}
