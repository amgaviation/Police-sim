import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useSaved } from '@/lib/saved';

/** An invite link. The code is kept until they have an account to use it with. */
export default function JoinRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { ready, keepInvite } = useSaved();
  useEffect(() => {
    if (ready && /^[A-Za-z0-9-]{8,12}$/.test(code)) keepInvite(code);
  }, [ready, code, keepInvite]);
  // Written before the phone's own notes are read, it would replace them.
  if (!ready) return null;
  return <Redirect href="/invite" />;
}
