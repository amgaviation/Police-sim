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
import { accountChanged, signedOut } from './changes';
import { keep, openPocket, recall } from './kept';

interface Member {
  id: string;
  email: string;
  /** Null until they verify a number. */
  phone: string | null;
  name: string | null;
  standing: 'active' | 'suspended' | 'closing';
  /** When a closing account is erased. */
  closingAt: string | null;
  /** They have said they are 18 or older, under some version of the terms. */
  adult: boolean;
}
/** The versions in force. They can change, and then people agree again. */
export interface Terms {
  member: string;
  work: string;
}
type Session =
  | { state: 'loading' }
  | { state: 'guest' }
  /** ready is false until they have given a name, confirmed their age, and agreed to the terms in force. */
  | { state: 'member'; member: Member; ready: boolean; terms: Terms; worksUnder: boolean }
  | { state: 'unreachable' };

const SessionContext = createContext<{ session: Session; refresh: () => Promise<void> }>({
  session: { state: 'loading' },
  refresh: () => Promise.resolve(),
});
export const useSession = () => use(SessionContext);

/** Who was here last time, for a phone with no signal. The server still decides everything that person asks for. */
function last(user?: User): Session {
  const seen = recall('member') as Session | undefined;
  return seen?.state === 'member' && (!user || seen.member.id === user.id)
    ? seen
    : { state: 'unreachable' };
}

async function load(user: User | undefined): Promise<Session> {
  await openPocket();
  // Offline with an expired token, Auth reports nobody but keeps the saved session.
  if (!user) return (await hasSavedSession()) ? last() : { state: 'guest' };
  const found = await ask(user);
  if (found.state === 'unreachable') return last(user);
  keep('member', found);
  return found;
}

async function ask(user: User): Promise<Session> {
  const [profile, account, settings] = await Promise.all([
    backend.from('profiles').select('display_name').eq('user_id', user.id).single(),
    backend
      .from('accounts')
      .select('adult_attested_at, terms_version, work_terms_version, status, closing_at')
      .eq('user_id', user.id)
      .single(),
    backend
      .from('settings')
      .select('key, value')
      .in('key', ['terms_version', 'work_terms_version']),
  ]);
  if (profile.error || account.error || settings.error) return { state: 'unreachable' };
  const name = profile.data.display_name;
  const version = (key: string) => {
    const found = settings.data.find((s) => s.key === key)?.value;
    return typeof found === 'string' ? found : '';
  };
  const terms = { member: version('terms_version'), work: version('work_terms_version') };
  const adult = account.data.adult_attested_at !== null;
  return {
    state: 'member',
    ready: name !== null && adult && account.data.terms_version === terms.member,
    terms,
    worksUnder: account.data.work_terms_version === terms.work,
    member: {
      id: user.id,
      email: user.email ?? '',
      phone: user.phone_confirmed_at && user.phone ? user.phone : null,
      name,
      standing: account.data.status as Member['standing'],
      closingAt: account.data.closing_at,
      adult,
    },
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ state: 'loading' });
  const state = useRef<Session['state']>('loading');
  // Slow answers must not replace newer ones.
  const turn = useRef(0);
  const show = useCallback(async (find: () => Promise<Session>, quiet = false) => {
    const mine = ++turn.current;
    const next = await find().catch((): Session => ({ state: 'unreachable' }));
    if (mine !== turn.current) return;
    // A look in the background that got no answer changes nothing.
    if (quiet && next.state === 'unreachable' && state.current === 'member') return;
    state.current = next.state;
    setSession(next);
  }, []);
  const refresh = useCallback(
    (quiet = false) =>
      show(async () => {
        const { data } = await backend.auth.getSession();
        return load(data.session?.user);
      }, quiet),
    [show],
  );
  useEffect(() => {
    const { data } = backend.auth.onAuthStateChange((event, current) => {
      if (event === 'TOKEN_REFRESHED' && state.current === 'member') return;
      if (event === 'SIGNED_OUT') signedOut.tell();
      // Auth holds a lock while this runs, so read the database after it returns.
      setTimeout(() => void show(() => load(current?.user)), 0);
    });
    // Someone who was here before gets in at once, on what the phone remembers, while the server is asked.
    void openPocket()
      .then(hasSavedSession)
      .then((saved) => {
        const known = saved ? last() : null;
        if (state.current !== 'loading' || known?.state !== 'member') return;
        state.current = 'member';
        setSession(known);
      });
    // Auth can spend half a minute retrying with no signal. Say so sooner; its answer still wins later.
    const patience = setTimeout(() => {
      if (state.current !== 'loading') return;
      void openPocket()
        .then(hasSavedSession)
        .then((saved) => {
          if (state.current !== 'loading') return;
          const now: Session = saved ? last() : { state: 'guest' };
          state.current = now.state;
          setSession(now);
        });
    }, 3000);
    const front = AppState.addEventListener('change', (next) => {
      if (next === 'active' && state.current !== 'loading' && state.current !== 'guest')
        void refresh(true);
    });
    const stop = accountChanged.on(() => void refresh(true));
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(patience);
      front.remove();
      stop();
    };
  }, [show, refresh]);
  const again = useCallback(() => refresh(), [refresh]);
  return <SessionContext value={{ session, refresh: again }}>{children}</SessionContext>;
}
