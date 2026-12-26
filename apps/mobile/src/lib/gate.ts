import { useRouter } from 'expo-router';
import { useSession } from './session';

/**
 * Sends someone through whatever they still need before they can post or work: an account, then a phone number.
 * The screen underneath keeps what they typed.
 */
export function useGate() {
  const router = useRouter();
  const { session } = useSession();
  const member = session.state === 'member' ? session.member : null;
  const joined = session.state === 'member' && session.ready;
  return {
    me: member?.id ?? null,
    joined,
    ready: joined && member?.phone !== null,
    /** They agreed to the worker agreement in force. */
    worksUnder: session.state === 'member' && session.worksUnder,
    /** True when they may go on. Otherwise opens the next step. */
    pass: () => {
      if (!joined) router.push('/sign-in');
      else if (member?.phone === null) router.push('/phone');
      else return true;
      return false;
    },
  };
}
