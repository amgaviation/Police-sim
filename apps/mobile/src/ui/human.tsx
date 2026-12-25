import { space } from '@illdoit/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { extra, site } from '@/lib/backend';
import { answerWith } from '@/lib/human';
import { Button } from './controls';
import { Text } from './text';
import { useTheme } from './theme';

/**
 * Cloudflare's check runs only in a web page, so ours opens here for a moment. Most people never have to touch it.
 * The page is our own, and only its messages count.
 */
export function HumanCheck() {
  const theme = useTheme();
  const waiting = useRef<((token: string | null) => void) | null>(null);
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const [failed, setFailed] = useState(false);
  const page = site('human');
  const finish = useCallback((token: string | null) => {
    waiting.current?.(token);
    waiting.current = null;
    setOpen(false);
  }, []);
  useEffect(() => {
    if (!extra.captcha) return;
    answerWith((answer) => {
      waiting.current?.(null);
      waiting.current = answer;
      setFailed(false);
      setRound((n) => n + 1);
      setOpen(true);
    });
    return () => {
      answerWith(undefined);
    };
  }, []);
  if (!open) return null;
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={() => finish(null)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg, padding: space.l, gap: space.l }}>
        <Text kind="title">Checking it’s really you asking</Text>
        <Text color="muted">
          {failed
            ? 'That didn’t work. Check your connection, then try again.'
            : 'This takes a second. It keeps people from sending codes to others.'}
        </Text>
        <View style={{ flex: 1 }}>
          <WebView
            key={round}
            source={{ uri: page }}
            style={{ backgroundColor: 'transparent' }}
            // Anything else a page tries to open stays shut.
            originWhitelist={[new URL(page).origin, 'https://challenges.cloudflare.com', 'about:*']}
            setSupportMultipleWindows={false}
            allowFileAccess={false}
            onError={() => setFailed(true)}
            onHttpError={() => setFailed(true)}
            onMessage={({ nativeEvent }) => {
              if (!nativeEvent.url.startsWith(page)) return;
              if (nativeEvent.data) finish(nativeEvent.data);
              else setFailed(true);
            }}
          />
        </View>
        {failed ? (
          <Button
            label="Try again"
            onPress={() => {
              setFailed(false);
              setRound(round + 1);
            }}
          />
        ) : null}
        <Button kind="secondary" label="Cancel" onPress={() => finish(null)} />
      </SafeAreaView>
    </Modal>
  );
}
