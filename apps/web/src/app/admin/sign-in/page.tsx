import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { place, siteKey, staff } from '@/lib/backend';
import { signOut } from '../actions';
import { EmailSteps, FactorStep, NewFactor } from './steps';

export const metadata: Metadata = { title: 'Console sign-in' };

export default async function SignInPage() {
  const client = await staff();
  const { data } = await client.auth.getClaims();
  const { data: roles } = data ? await client.rpc('my_staff_roles') : { data: null };
  // The database answers only to a second factor from today.
  if (roles?.length && !(await client.rpc('staff_home', { days: 1 })).error) redirect('/admin');
  const { data: factors } = roles?.length ? await client.auth.mfa.listFactors() : { data: null };
  return (
    <main className="narrow card">
      <h1>Console</h1>
      {!data ? (
        <EmailSteps siteKey={siteKey} place={place} />
      ) : !roles?.length ? (
        <p>This account isn’t on the team. An owner can add it.</p>
      ) : factors?.totp.length ? (
        <FactorStep />
      ) : (
        <NewFactor />
      )}
      {data ? (
        <form action={signOut}>
          <button>Sign out</button>
        </form>
      ) : null}
    </main>
  );
}
