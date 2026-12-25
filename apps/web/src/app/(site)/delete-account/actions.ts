'use server';

import { guest } from '@/lib/backend';
import { codeIn, emailCode, given, type CodeStep } from '@/lib/codes';
import { settings } from '@/lib/settings';
import { refusal } from '@/lib/words';

export interface Closed {
  problem?: string;
  days?: number;
}
const why: Record<string, string> = {
  jobs_open:
    'You have a job under way. Finish or cancel it in the app first, so nobody is left waiting or unpaid.',
  staff_account: 'This account is on our team. An owner has to take it off first.',
};

export const sendCode = async (_: CodeStep, form: FormData) => emailCode(guest(), form);

/** Closes the account. No session is ever kept here. */
export async function deleteAccount(_: Closed, form: FormData): Promise<Closed> {
  const client = guest();
  const { error } = await client.auth.verifyOtp({
    type: 'email',
    email: given(form, 'email'),
    token: codeIn(form),
  });
  if (error) return { problem: refusal(error.message) };
  const closed = await client.rpc('close_account');
  await client.auth.signOut({ scope: 'local' });
  if (closed.error) return { problem: why[closed.error.message] ?? refusal('') };
  return { days: (await settings()).number('deletion_wait_days') };
}
