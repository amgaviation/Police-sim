import { iconSize } from '@illdoit/shared';
import CloudOff from 'lucide-react-native/icons/cloud-off';
import { useState } from 'react';
import { stopSharing } from '@/lib/arrive';
import { backend } from '@/lib/backend';
import { useSession } from '@/lib/session';
import { useTheme } from '@/ui/theme';
import { EmptyTab } from './empty-tab';

/** The phone holds a session, but the account behind it cannot be read right now. */
export function Unreachable() {
  const theme = useTheme();
  const { refresh } = useSession();
  const [trying, setTrying] = useState(false);
  const retry = async () => {
    if (trying) return;
    setTrying(true);
    await refresh();
    setTrying(false);
  };
  // Works with no signal too: this phone forgets them, whatever the server knows.
  const leave = async () => {
    await stopSharing().catch(() => undefined);
    await backend.auth.signOut({ scope: 'local' });
  };
  return (
    <EmptyTab
      picture={<CloudOff size={iconSize.feature} color={theme.accent} />}
      title="We can’t load your account"
      detail="You’re still signed in. Check your signal, then try again."
      action={{ label: trying ? 'Trying' : 'Try again', onPress: () => void retry() }}
      other={{ label: 'Sign out', onPress: () => void leave() }}
    />
  );
}

/** A mistake of ours that would otherwise close the app. */
export function Broken({ retry }: { retry: () => void }) {
  const theme = useTheme();
  return (
    <EmptyTab
      picture={<CloudOff size={iconSize.feature} color={theme.accent} />}
      title="This screen broke"
      detail="That’s our mistake. What you typed is saved. Try again, and if it keeps happening, tell us from your account page."
      action={{ label: 'Try again', onPress: retry }}
    />
  );
}
