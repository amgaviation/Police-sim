import { iconSize } from '@illdoit/shared';
import CloudOff from 'lucide-react-native/icons/cloud-off';
import { useState } from 'react';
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
  return (
    <EmptyTab
      picture={<CloudOff size={iconSize.feature} color={theme.accent} />}
      title="We can’t load your account"
      detail="You’re still signed in. Check your signal, then try again."
      action={{ label: trying ? 'Trying' : 'Try again', onPress: () => void retry() }}
    />
  );
}
