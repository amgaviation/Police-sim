import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useSaved } from '@/lib/saved';
import { useSession } from '@/lib/session';

/** An invite link. The code waits until someone new has joined. A member sees it filled in, and decides. */
export default function JoinRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { ready, keepInvite } = useSaved();
  const { session } = useSession();
  const good = /^[A-Za-z0-9-]{8,12}$/.test(code);
  const guest = session.state === 'guest';
  useEffect(() => {
    if (ready && good && guest) keepInvite(code);
  }, [ready, good, guest, code, keepInvite]);
  // Written before the phone's own notes are read, it would replace them.
  if (!ready || session.state === 'loading') return null;
  return <Redirect href={good && !guest ? { pathname: '/invite', params: { code } } : '/invite'} />;
}
