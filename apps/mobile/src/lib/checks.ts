import { answerOf, backend } from './backend';

export type CheckKind = 'identity' | 'background';
type Ask =
  | { do: 'start' | 'refresh'; kind: CheckKind }
  | { do: 'fake'; kind: CheckKind; outcome: string }
  | {
      do: 'prove';
      phone: string;
      platform: 'ios' | 'android';
      key?: string;
      attestation?: string;
      assertion?: string;
      token?: string;
    };

/** Asks the server to deal with the company that checks IDs, or to check this phone. Throws the reason when it refuses. */
export async function check<T = unknown>(body: Ask): Promise<T> {
  const { data, error } = (await backend.functions.invoke<T>('check', { body })) as {
    data: T | null;
    error: unknown;
  };
  if (error) throw new Error(await answerOf(error));
  return data as T;
}

/** Why a check stopped, in words that say what to do. */
export const checkProblems: Record<string, string> = {
  document:
    'We couldn’t read your ID. Use the real card, in good light, with all four corners showing.',
  document_expired: 'That ID has expired. Use one that’s still good.',
  document_type: 'We can’t use that kind of ID. Use a driver’s license, state ID, or passport.',
  selfie: 'Your selfie didn’t match your ID. Try again in good light, without a hat or glasses.',
  under_18: 'You have to be 18 or older to use this app.',
  declined: 'You stopped before the end. You can start again when you’re ready.',
  stopped: 'It wasn’t finished. You can start again when you’re ready.',
  needs_you: 'It isn’t finished yet. Pick up where you left off.',
  not_confirmed: 'We couldn’t confirm this check was about you. Try again, using your own ID.',
  unsure: 'A person on our team is taking a look. We’ll email you.',
  review: 'A person on our team is reading your report. We’ll email you, usually within two days.',
  pre_adverse:
    'Something in your report may stop you from doing some jobs. Nothing is decided yet. The company that ran it emailed you a copy and your rights. If anything is wrong, tell them now.',
  adverse:
    'We decided not to approve you for work that needs this check. The company that ran it emailed you the reasons, a copy, and how to dispute it. You can still do jobs that don’t need one.',
  disputed: 'You told the company something is wrong. We’re waiting for their answer.',
};
