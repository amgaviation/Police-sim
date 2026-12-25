import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { changed, signedOut } from './changes';
import { explain } from './problems';

/** The last answer to each question, so going back to a screen shows it at once. Holds personal data: memory only. */
const kept = new Map<string, unknown>();
signedOut.on(() => kept.clear());

/**
 * Loads something and keeps it fresh: when the screen comes back, and when the server says something changed.
 * A failed refresh keeps the old answer and adds a problem. A null key waits.
 */
export function useLoad<T>(
  key: string | null,
  load: () => Promise<T>,
  /** Also asks again this often while the screen is in front, for things the server doesn't announce. */
  every?: number,
) {
  const [answer, setAnswer] = useState<{ key: string | null; data?: T; problem?: string }>({
    key: null,
  });
  const [attempt, setAttempt] = useState(0);
  const run = useEffectEvent(load);
  useEffect(() => {
    if (key === null) return;
    let current = true;
    run().then(
      (data) => {
        kept.set(key, data);
        if (current) setAnswer({ key, data });
      },
      (error: unknown) => {
        if (current) setAnswer({ key, problem: explain(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [key, attempt]);
  const again = useCallback(() => setAttempt((n) => n + 1), []);
  const opened = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (opened.current) again();
      opened.current = true;
      const stop = changed.on(again);
      const timer = every === undefined ? undefined : setInterval(again, every);
      return () => {
        stop();
        clearInterval(timer);
      };
    }, [again, every]),
  );
  const mine = answer.key === key ? answer : undefined;
  return {
    data: mine?.data ?? (key === null ? undefined : (kept.get(key) as T | undefined)),
    problem: mine?.problem,
    /** False while `data` is only what we remember from last time. */
    fresh: mine?.data !== undefined,
    again,
  };
}
