import { space } from '@illdoit/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { extra, site } from '@/lib/backend';
import { answerWith } from '@/lib/human';
import { Button } from './controls';
import { SkeletonRows } from './surfaces';
import { Text } from './text';
import { useTheme } from './theme';

/**
 * Cloudflare's check runs only in a web page, so ours opens here for a moment. Most people never have to touch it.
 * The page is our own, and only its messages count.
 */
const sorry = 'That didn’t work. Check your connection, then try again.';

export function HumanCheck() {
  const theme = useTheme();
  const waiting = useRef<((token: string | null) => void) | null>(null);
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const page = site('human');
  const own = new URL(page).origin;
  const allowed = [`${own}/`, 'https://challenges.cloudflare.com/', 'about:'];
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
      setLoaded(false);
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
        <Text heading kind="title" announce="Checking it’s really you asking">
          Checking it’s really you asking
        </Text>
        <Text color="muted" announce={failed ? sorry : undefined}>
          {failed ? sorry : 'This takes a second. It keeps people from sending codes to others.'}
        </Text>
        {loaded || failed ? null : <SkeletonRows count={1} label="Loading the check" />}
        <View style={{ flex: 1 }}>
          <WebView
            key={round}
            source={{ uri: page }}
            style={{ backgroundColor: 'transparent' }}
            // Anything else a page tries to open stays shut.
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={({ url }) => allowed.some((from) => url.startsWith(from))}
            onLoadEnd={() => setLoaded(true)}
            setSupportMultipleWindows={false}
            allowFileAccess={false}
            onError={() => setFailed(true)}
            onHttpError={() => setFailed(true)}
            onMessage={({ nativeEvent }) => {
              if (!nativeEvent.url.startsWith(`${own}/`)) return;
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
