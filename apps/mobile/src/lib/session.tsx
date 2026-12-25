import type { User } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { backend } from './backend';

interface Member {
  id: string;
  email: string;
  /** Null until they verify a number. */
  phone: string | null;
  name: string | null;
}
type Session =
  | { state: 'loading' }
  | { state: 'guest' }
  /** ready is false until they have given a name and confirmed their age. */
  | { state: 'member'; member: Member; ready: boolean }
  | { state: 'unreachable' };

const SessionContext = createContext<{ session: Session; refresh: () => Promise<void> }>({
  session: { state: 'loading' },
  refresh: () => Promise.resolve(),
});
export const useSession = () => use(SessionContext);

async function load(user: User | undefined): Promise<Session> {
  if (!user) return { state: 'guest' };
  const [profile, account] = await Promise.all([
    backend.from('profiles').select('display_name').eq('user_id', user.id).single(),
    backend.from('accounts').select('adult_attested_at').eq('user_id', user.id).single(),
  ]);
  if (profile.error || account.error) return { state: 'unreachable' };
  const name = profile.data.display_name;
  return {
    state: 'member',
    ready: name !== null && account.data.adult_attested_at !== null,
    member: {
      id: user.id,
      email: user.email ?? '',
      phone: user.phone_confirmed_at && user.phone ? user.phone : null,
      name,
    },
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ state: 'loading' });
  const refresh = useCallback(async () => {
    const { data } = await backend.auth.getSession();
    setSession(await load(data.session?.user));
  }, []);
  useEffect(() => {
    const { data } = backend.auth.onAuthStateChange((event, current) => {
      if (event === 'TOKEN_REFRESHED') return;
      // Auth holds a lock while this runs, so read the database after it returns.
      setTimeout(() => {
        void load(current?.user).then(setSession);
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return <SessionContext value={{ session, refresh }}>{children}</SessionContext>;
}
