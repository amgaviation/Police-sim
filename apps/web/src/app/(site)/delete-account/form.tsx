'use client';

import { useActionState } from 'react';
import { Field, Said } from '@/ui/form';
import { deleteAccount } from './actions';

export function DeleteForm() {
  const [step, act, busy] = useActionState(deleteAccount, {});
  if (step.days !== undefined) {
    return (
      <p className="notice" role="status">
        Your account is hidden now and will be deleted in {step.days} days. To keep it, sign in to
        the app before then and tap “Keep my account”.
      </p>
    );
  }
  return (
    <form action={act} className="stack narrow">
      {step.email ? (
        <>
          <p>If {step.email} has an account, a code is on its way there.</p>
          <Field
            key="code"
            label="Code from the email"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
          />
        </>
      ) : (
        <Field
          key="email"
          label="The email you sign in with"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
      )}
      {step.problem ? <Said problem={step.problem} /> : null}
      <div className="buttons">
        <button className={step.email ? 'danger' : 'main'} disabled={busy}>
          {step.email ? 'Delete my account' : 'Send a code'}
        </button>
        {step.email ? (
          <button name="again" value="yes" formNoValidate disabled={busy}>
            Use another email
          </button>
        ) : null}
      </div>
    </form>
  );
}
