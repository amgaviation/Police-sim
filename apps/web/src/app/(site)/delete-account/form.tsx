'use client';

import { useActionState } from 'react';
import { Field, Said } from '@/ui/form';
import { Human } from '@/ui/human';
import { deleteAccount, sendCode } from './actions';

export function DeleteForm({ siteKey }: { siteKey: string | null }) {
  const [step, act, busy] = useActionState(sendCode, {});
  if (step.email) return <Confirm email={step.email} />;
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

function Confirm({ email }: { email: string }) {
  const [closed, act, busy] = useActionState(deleteAccount, {});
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
