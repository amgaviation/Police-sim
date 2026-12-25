import type { SupabaseClient } from '@supabase/supabase-js';
import { refusal } from '@/lib/words';

export interface CodeStep {
  email?: string;
  problem?: string;
}
export const given = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};
export const codeIn = (form: FormData) => given(form, 'code').replace(/\s/g, '');

/** Emails a code. The answer is the same whether or not there is an account. */
export async function emailCode(client: SupabaseClient, form: FormData): Promise<CodeStep> {
  const email = given(form, 'email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { problem: 'That email doesn’t look right. Check it for a typo.' };
  }
  const captchaToken = given(form, 'cf-turnstile-response');
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, ...(captchaToken ? { captchaToken } : {}) },
  });
  if (error && /rate limit|only request this after/i.test(error.message)) {
    return { problem: refusal(error.message) };
  }
  if (error?.code === 'captcha_failed') {
    return { problem: 'We couldn’t tell that a person is asking. Wait a second, then try again.' };
  }
  return { email };
}
