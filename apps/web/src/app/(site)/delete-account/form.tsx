'use client';

import { useActionState } from 'react';
import { codeIn, emailCode, given, type CodeStep } from '@/lib/codes';
import { visitor, type Place } from '@/lib/visitor';
import { refusal } from '@/lib/words';
import { Field, Said } from '@/ui/form';
import { Human } from '@/ui/human';

interface Closed {
  problem?: string;
  days?: number;
}
const why: Record<string, string> = {
  jobs_open:
    'You have a job under way. Finish or cancel it in the app first, so nobody is left waiting or unpaid.',
  staff_account: 'This account is on our team. An owner has to take it off first.',
};

/** Closes the account, from this browser. No session is kept. */
async function close(place: Place, days: number, form: FormData): Promise<Closed> {
  const client = visitor(place);
  const { error } = await client.auth.verifyOtp({
    type: 'email',
    email: given(form, 'email'),
    token: codeIn(form),
  });
  if (error) return { problem: refusal(error.message) };
  const closed = await client.rpc('close_account');
  await client.auth.signOut({ scope: 'local' });
  return closed.error ? { problem: why[closed.error.message] ?? refusal('') } : { days };
}

export function DeleteForm({
  siteKey,
  place,
  days,
}: {
  siteKey: string | null;
  place: Place;
  days: number;
}) {
  const [step, act, busy] = useActionState(
    (_: CodeStep, form: FormData) => emailCode(visitor(place), form),
    {},
  );
  if (step.email) return <Confirm email={step.email} place={place} days={days} />;
  return (
    <form action={act} className="stack narrow">
      <Field
        label="The email you sign in with"
        name="email"
        type="email"
        autoComplete="email"
        required
      />
      <Human siteKey={siteKey} after={step.problem ? step : undefined} />
      {step.problem ? <Said problem={step.problem} /> : null}
      <div className="buttons">
        <button className="main" disabled={busy}>
          Send a code
        </button>
      </div>
    </form>
  );
}

function Confirm({ email, place, days }: { email: string; place: Place; days: number }) {
  const [closed, act, busy] = useActionState(
    (_: Closed, form: FormData) => close(place, days, form),
    {},
  );
  if (closed.days !== undefined) {
    return (
      <p className="notice" role="status">
        Your account is hidden now and will be deleted in {closed.days} days. To keep it, sign in to
        the app before then and tap “Keep my account”.
      </p>
    );
  }
  return (
    <form action={act} className="stack narrow">
      <p role="status">If {email} has an account, a code is on its way there.</p>
      <input type="hidden" name="email" value={email} />
      <Field
        label="Code from the email"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        required
      />
      {closed.problem ? <Said problem={closed.problem} /> : null}
      <div className="buttons">
        <button className="danger" disabled={busy}>
          Delete my account
        </button>
        <a className="button" href="/delete-account">
          Use another email
        </a>
      </div>
    </form>
  );
}
