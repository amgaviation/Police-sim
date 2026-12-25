import { ask, rows } from './ask';
import { backend } from './backend';
import { useGate } from './gate';
import { useLoad } from './load';

/** Whether this member has Pro right now. The server decides again wherever it matters. */
export function usePro() {
  const { me } = useGate();
  return useLoad(me && `pro:${me}`, async () => {
    const [on, plan] = await Promise.all([
      ask('am_pro'),
      rows(backend.from('memberships').select('until, renews, store').limit(1)),
    ]);
    return { on: on, plan: plan[0] ?? null };
  });
}
