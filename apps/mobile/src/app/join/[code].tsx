import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useSaved } from '@/lib/saved';

/** An invite link. The code is kept until they have an account to use it with. */
export default function JoinRoute() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { keepInvite } = useSaved();
  useEffect(() => {
    if (/^[A-Za-z0-9-]{8,12}$/.test(code)) keepInvite(code);
  }, [code, keepInvite]);
  return <Redirect href="/invite" />;
}
