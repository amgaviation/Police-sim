import type { User } from '@supabase/supabase-js';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { backend, hasSavedSession } from './backend';
import { signedOut } from './changes';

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
  // Offline with an expired token, Auth reports nobody but keeps the saved session.
  if (!user) return { state: (await hasSavedSession()) ? 'unreachable' : 'guest' };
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
  const state = useRef<Session['state']>('loading');
  // Slow answers must not replace newer ones.
  const turn = useRef(0);
  const show = useCallback(async (find: () => Promise<Session>) => {
    const mine = ++turn.current;
    const next = await find().catch((): Session => ({ state: 'unreachable' }));
    if (mine !== turn.current) return;
    state.current = next.state;
    setSession(next);
  }, []);
  const refresh = useCallback(
    () =>
      show(async () => {
        const { data } = await backend.auth.getSession();
        return load(data.session?.user);
      }),
    [show],
  );
  useEffect(() => {
    const { data } = backend.auth.onAuthStateChange((event, current) => {
      if (event === 'TOKEN_REFRESHED' && state.current === 'member') return;
      if (event === 'SIGNED_OUT') signedOut.tell();
      // Auth holds a lock while this runs, so read the database after it returns.
      setTimeout(() => void show(() => load(current?.user)), 0);
    });
    // Auth can spend half a minute retrying with no signal. Say so sooner; its answer still wins later.
    const patience = setTimeout(() => {
      if (state.current !== 'loading') return;
      void hasSavedSession().then((saved) => {
        if (state.current !== 'loading') return;
        state.current = saved ? 'unreachable' : 'guest';
        setSession({ state: saved ? 'unreachable' : 'guest' });
      });
    }, 5000);
    const front = AppState.addEventListener('change', (next) => {
      if (next === 'active' && state.current === 'unreachable') void refresh();
    });
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(patience);
      front.remove();
    };
  }, [show, refresh]);
  return <SessionContext value={{ session, refresh }}>{children}</SessionContext>;
}
