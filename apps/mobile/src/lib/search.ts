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
}

/** Services matching everyday words. Earlier results stay up while newer ones load. */
export function useServiceSearch(query: string) {
  const words = query.trim();
  const [answer, setAnswer] = useState<Answer>({ words: '', services: [], failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (words.length < 2) return;
    let current = true;
    const pause = setTimeout(() => {
      void backend.rpc('search_services', { query: words, max_results: 8 }).then((result) => {
        if (current)
          setAnswer({ words, services: result.data ?? [], failed: result.error !== null });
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
    failed: answer.failed && answer.words === words,
    retry: () => {
      setAnswer({ words: '', services: [], failed: false });
      setAttempt((n) => n + 1);
    },
  };
}
