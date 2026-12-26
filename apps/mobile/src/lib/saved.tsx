import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { signedOut } from './changes';
import { dropAllPhotos } from './photo-files';
import { dropShared } from './share-file';

// Plain storage on the phone: drafts and preferences only. No codes, keys, or gate codes.
const DRAFT = 'draft:';

export interface DraftNote {
  service: string;
  title: string;
  worker: string | null;
  /** The rest of what reopens the same form. */
  book: boolean;
  phrase: string;
  from: string | null;
}
interface Saved {
  ready: boolean;
  /** Where to look for people. */
  zip: string | null;
  setZip: (zip: string) => void;
  /** Whether the block shows people to hire or jobs to do. */
  working: boolean;
  setWorking: (working: boolean) => void;
  /** The job someone started posting and has not finished. */
  draft: DraftNote | null;
  noteDraft: (draft: DraftNote | null) => void;
  /** A code from an invite link someone opened before joining. */
  invite: string | null;
  keepInvite: (code: string | null) => void;
}

/** The next person on this phone must not see the last one's drafts. */
async function forgetDrafts() {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(DRAFT));
  await AsyncStorage.multiRemove(keys);
  dropAllPhotos();
  dropShared();
}

/** Nothing, when what was written can no longer be read. A form that starts empty beats one that never opens. */
function parsed<T>(text: string): Partial<T> {
  try {
    return JSON.parse(text) as Partial<T>;
  } catch {
    return {};
  }
}

const Context = createContext<Saved | null>(null);

export function useSaved(): Saved {
  const saved = use(Context);
  if (!saved) throw new Error('useSaved needs SavedProvider.');
  return saved;
}

interface Prefs {
  zip: string | null;
  working: boolean;
  draft: DraftNote | null;
  invite: string | null;
}

export function SavedProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs & { ready: boolean }>({
    ready: false,
    zip: null,
    working: false,
    draft: null,
    invite: null,
  });
  useEffect(() => {
    void AsyncStorage.getItem('prefs')
      .catch(() => null)
      .then((text) => {
        setPrefs((now) => ({
          ...now,
          ...(text ? parsed<Prefs>(text) : {}),
          ready: true,
        }));
      });
  }, []);
  const change = useCallback((next: Partial<Prefs>) => {
    setPrefs((now) => {
      const { ready, ...all } = { ...now, ...next };
      AsyncStorage.setItem('prefs', JSON.stringify(all)).catch(() => undefined);
      return { ...all, ready };
    });
  }, []);
  useEffect(
    () =>
      signedOut.on(() => {
        change({ draft: null, working: false });
        void forgetDrafts().catch(() => undefined);
      }),
    [change],
  );
  const noteDraft = useCallback((draft: DraftNote | null) => change({ draft }), [change]);
  const keepInvite = useCallback((invite: string | null) => change({ invite }), [change]);
  return (
    <Context
      value={{
        ...prefs,
        setZip: (zip) => change({ zip }),
        setWorking: (working) => change({ working }),
        noteDraft,
        keepInvite,
      }}
    >
      {children}
    </Context>
  );
}

/** Saves a form on the phone as it is filled in, so losing signal or closing the app loses nothing. */
export function useDraft<T extends object>(name: string, empty: T) {
  const [value, setValue] = useState<T>(empty);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let current = true;
    void AsyncStorage.getItem(DRAFT + name)
      .catch(() => null)
      .then((text) => {
        if (!current) return;
        if (text) setValue((now) => ({ ...now, ...parsed<T>(text) }));
        setReady(true);
      });
    return () => {
      current = false;
    };
  }, [name]);
  const change = useCallback(
    (next: Partial<T> | ((now: T) => Partial<T>)) => {
      setValue((now) => {
        const all = { ...now, ...(typeof next === 'function' ? next(now) : next) };
        AsyncStorage.setItem(DRAFT + name, JSON.stringify(all)).catch(() => undefined);
        return all;
      });
    },
    [name],
  );
  const clear = useCallback(() => AsyncStorage.removeItem(DRAFT + name), [name]);
  return { value, change, clear, ready };
}
