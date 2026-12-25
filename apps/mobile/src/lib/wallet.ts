import { answerOf, backend } from './backend';

type Ask =
  | { do: 'add_card' | 'open_payouts' | 'check_payouts' | 'check_pro' }
  | { do: 'card_added'; setup: string; test?: string }
  | { do: 'confirm' | 'confirmed'; payment: string }
  | { do: 'fake_pro'; on: boolean };

/** Asks the server to deal with the payment provider. Throws the reason when it refuses. */
export async function wallet<T = unknown>(body: Ask): Promise<T> {
  const { data, error } = (await backend.functions.invoke<T>('wallet', { body })) as {
    data: T | null;
    error: unknown;
  };
  if (error) throw new Error(await answerOf(error));
  return data as T;
}
