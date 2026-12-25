'use server';

import { guest } from '@/lib/backend';
import { settings } from '@/lib/settings';
import { refusal } from '@/lib/words';

export interface Step {
  email?: string;
  problem?: string;
  days?: number;
}
const given = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};
const why: Record<string, string> = {
  jobs_open:
    'You have a job under way. Finish or cancel it in the app first, so nobody is left waiting or unpaid.',
  staff_account: 'This account is on our team. An owner has to take it off first.',
};

/** Emails a code, then closes the account. No session is ever kept here. */
export async function deleteAccount(before: Step, form: FormData): Promise<Step> {
  if (given(form, 'again')) return {};
  const client = guest();
  if (!before.email) {
    const email = given(form, 'email').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { problem: 'That email doesn’t look right. Check it for a typo.' };
    }
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    // The same answer whether or not there is an account.
    if (error && /rate limit|only request this after/i.test(error.message)) {
      return { problem: refusal(error.message) };
    }
    return { email };
  }
  const { error } = await client.auth.verifyOtp({
    type: 'email',
    email: before.email,
    token: given(form, 'code').replace(/\s/g, ''),
  });
  if (error) return { email: before.email, problem: refusal(error.message) };
  const closed = await client.rpc('close_account');
  await client.auth.signOut({ scope: 'local' });
  if (closed.error) return { problem: why[closed.error.message] ?? refusal('') };
  return { days: (await settings()).number('deletion_wait_days') };
}
