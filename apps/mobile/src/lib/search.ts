import { useEffect, useState } from 'react';
import { backend } from './backend';

export interface FoundService {
  id: string;
  name: string;
  category: string;
}
interface Answer {
  /** The words these results are for. */
  words: string;
  services: FoundService[];
  failed: boolean;
  /** A category we know the words belong to but do not offer yet. */
  notYet: string | null;
}
const nothing: Answer = { words: '', services: [], failed: false, notYet: null };

/** Services matching everyday words. Earlier results stay up while newer ones load. */
export function useServiceSearch(query: string) {
  const words = query.trim();
  const [answer, setAnswer] = useState(nothing);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (words.length < 2) return;
    let current = true;
    const pause = setTimeout(() => {
      void Promise.all([
        backend.rpc('search_services', { query: words, max_results: 8 }),
        backend.rpc('not_offered_yet', { query: words }),
      ]).then(([found, off]) => {
        if (!current) return;
        const notYet = off.data ?? null;
        setAnswer({ words, services: found.data ?? [], failed: found.error !== null, notYet });
      });
    }, 180);
    return () => {
      current = false;
      clearTimeout(pause);
    };
  }, [words, attempt]);
  return {
    asking: words.length >= 2,
    waiting: words.length >= 2 && answer.words !== words,
    services: words.length >= 2 ? answer.services : [],
    notYet: words.length >= 2 ? answer.notYet : null,
    failed: answer.failed && answer.words === words,
    retry: () => {
      setAnswer(nothing);
      setAttempt((n) => n + 1);
    },
  };
}
