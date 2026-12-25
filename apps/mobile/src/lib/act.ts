import { useRef, useState } from 'react';
import { feel } from '@/ui/haptics';
import { accountChanged } from './changes';
import { explain, isAboutAccount } from './problems';

/** Runs one action at a time, with a firm tick when it lands and an explanation when it doesn't. */
export function useAct() {
  const [busy, setBusy] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const running = useRef(false);
  const act = async (name: string, work: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(name);
    setProblem(undefined);
    try {
      await work();
      feel('confirm');
      return true;
    } catch (error) {
      feel('refuse');
      if (isAboutAccount(error)) accountChanged.tell();
      setProblem(explain(error));
      return false;
    } finally {
      running.current = false;
      setBusy(undefined);
    }
  };
  return { act, busy, problem, setProblem };
}
