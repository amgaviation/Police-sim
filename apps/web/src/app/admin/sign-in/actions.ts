'use server';

import { redirect } from 'next/navigation';
import { staff } from '@/lib/backend';
import { codeIn, given } from '@/lib/codes';
import { tooMany } from '@/lib/limit';
import { refusal } from '@/lib/words';

export interface Step {
  problem?: string;
  /** What an authenticator app needs the first time. */
  factor?: { id: string; qr: string; secret: string };
}

export async function enterCode(_: Step, form: FormData): Promise<Step> {
  if (await tooMany()) return { problem: 'Too many tries. Wait ten minutes, then try again.' };
  const client = await staff();
  const { error } = await client.auth.verifyOtp({
    type: 'email',
    email: given(form, 'email'),
    token: codeIn(form),
  });
  if (error) return { problem: refusal(error.message) };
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
    code: codeIn(form),
  });
  if (error) return { ...before, problem: refusal(error.message) };
  redirect('/admin');
}
