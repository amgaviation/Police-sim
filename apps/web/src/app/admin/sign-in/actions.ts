'use server';

import { redirect } from 'next/navigation';
import { staff } from '@/lib/backend';
import { refusal } from '@/lib/words';

export interface Step {
  email?: string;
  problem?: string;
  /** What an authenticator app needs the first time. */
  factor?: { id: string; qr: string; secret: string };
}
const given = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};

export async function signIn(before: Step, form: FormData): Promise<Step> {
  const client = await staff();
  if (given(form, 'again')) return {};
  if (!before.email) {
    const email = given(form, 'email').toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { problem: 'Check the email.' };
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
  redirect('/admin/sign-in');
}

/** Sets up an authenticator app. The database allows it only soon after signing in. */
export async function startFactor(): Promise<Step> {
  const client = await staff();
  const { error: stale } = await client.rpc('allow_contact_change');
  if (stale) {
    await client.auth.signOut({ scope: 'local' });
    redirect('/admin/sign-in');
  }
  const { data: had } = await client.auth.mfa.listFactors();
  for (const factor of had?.all ?? []) {
    if (factor.status !== 'verified') await client.auth.mfa.unenroll({ factorId: factor.id });
  }
  const { data, error } = await client.auth.mfa.enroll({ factorType: 'totp' });
  if (error) return { problem: refusal(error.message) };
  return { factor: { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret } };
}

export async function confirmFactor(before: Step, form: FormData): Promise<Step> {
  const client = await staff();
  let id = before.factor?.id;
  if (!id) {
    const { data } = await client.auth.mfa.listFactors();
    id = data?.totp[0]?.id;
  }
  if (!id) redirect('/admin/sign-in');
  const { error } = await client.auth.mfa.challengeAndVerify({
    factorId: id,
    code: given(form, 'code').replace(/\s/g, ''),
  });
  if (error) return { ...before, problem: refusal(error.message) };
  redirect('/admin');
}
