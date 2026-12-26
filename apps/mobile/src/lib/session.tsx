import AsyncStorage from '@react-native-async-storage/async-storage';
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
import { appleUnfinished } from './apple-step';
import { keep, openPocket, recall, whoAsks } from './kept';
import { isOffline } from './problems';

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
  | {
      state: 'member';
      member: Member;
      ready: boolean;
      terms: Terms;
      worksUnder: boolean;
      remembered?: true;
    }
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
    ? { ...seen, remembered: true }
    : { state: 'unreachable' };
}

async function load(user: User | undefined): Promise<Session> {
  await openPocket();
  // Offline with an expired token, Auth reports nobody but keeps the saved session.
  if (!user) {
    if (await hasSavedSession()) return last();
    await noteOwner(null);
    return { state: 'guest' };
  }
  // They came in with Apple, and we do not have what ends that link yet.
  if (await appleUnfinished()) return { state: 'guest' };
  await noteOwner(user.id);
  const asker = whoAsks();
  const found = await ask(user);
  if (found === 'offline') return last(user);
  if (found.state === 'member') keep('member', found, asker);
  return found;
}

/**
 * Whose things are on this phone. The server can end a session while the app is closed, and then nobody hears "signed out",
 * so the next start notices that the owner is gone, or is someone else, and clears up.
 */
const OWNER = 'owner';
async function noteOwner(id: string | null) {
  const before = await AsyncStorage.getItem(OWNER).catch(() => null);
  if (before === id) return;
  if (before !== null) signedOut.tell();
  await (id ? AsyncStorage.setItem(OWNER, id) : AsyncStorage.removeItem(OWNER)).catch(
    () => undefined,
  );
}

async function ask(user: User): Promise<Session | 'offline'> {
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
  if (profile.error || account.error || settings.error) {
    // No answer is one thing. A refusal is another, and what we remember does not outrank it.
    const why = account.error ?? profile.error ?? settings.error;
    return isOffline(why) ? 'offline' : { state: 'unreachable' };
  }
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
  /** What is on screen came from this phone, and the server has not been asked yet. */
  const remembered = useRef(false);
  // Slow answers must not replace newer ones.
  const turn = useRef(0);
  const show = useCallback(async (find: () => Promise<Session>, quiet = false) => {
    const mine = ++turn.current;
    const next = await find().catch((): Session => ({ state: 'unreachable' }));
    if (mine !== turn.current) return;
    // A look in the background that got no answer changes nothing.
    if (quiet && next.state === 'unreachable' && state.current === 'member') return;
    state.current = next.state;
    remembered.current = next.state === 'member' && next.remembered === true;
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
      if (event === 'TOKEN_REFRESHED' && state.current === 'member' && !remembered.current) return;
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
        remembered.current = true;
        setSession(known);
      })
      .catch(() => undefined);
    // Auth can spend half a minute retrying with no signal. Say so sooner; its answer still wins later.
    const patience = setTimeout(() => {
      if (state.current !== 'loading') return;
      void openPocket()
        .then(hasSavedSession)
        .then((saved) => {
          if (state.current !== 'loading') return;
          const now: Session = saved ? last() : { state: 'guest' };
          state.current = now.state;
          remembered.current = now.state === 'member';
          setSession(now);
        })
        .catch(() => undefined);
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
