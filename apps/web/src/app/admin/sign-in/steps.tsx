'use client';

import { useActionState } from 'react';
import { Field, Said } from '@/ui/form';
import { confirmFactor, signIn, startFactor, type Step } from './actions';

const none: Step = {};
const code = {
  name: 'code',
  inputMode: 'numeric',
  autoComplete: 'one-time-code',
  pattern: '[0-9 ]{6,7}',
  required: true,
  autoFocus: true,
} as const;

export function EmailSteps() {
  const [step, act, busy] = useActionState(signIn, none);
  return (
    <form action={act} className="stack">
      {step.email ? (
        <>
          <p>If {step.email} is on the team, a code is on its way there.</p>
          <Field key="code" label="Code from the email" {...code} />
        </>
      ) : (
        <Field key="email" label="Work email" name="email" type="email" required autoFocus />
      )}
      {step.problem ? <Said problem={step.problem} /> : null}
      <div className="buttons">
        <button className="main" disabled={busy}>
          {step.email ? 'Sign in' : 'Send a code'}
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

export function FactorStep() {
  const [step, act, busy] = useActionState(confirmFactor, none);
  return (
    <form action={act} className="stack">
      <Field label="Code from your authenticator app" {...code} />
      {step.problem ? <Said problem={step.problem} /> : null}
      <div className="buttons">
        <button className="main" disabled={busy}>
          Open the console
        </button>
      </div>
    </form>
  );
}

export function NewFactor() {
  const [step, start, starting] = useActionState(startFactor, none);
  return step.factor ? (
    <Confirm first={step} />
  ) : (
    <form action={start} className="stack">
      <p>The console needs a second step: a code from an authenticator app on your phone.</p>
      {step.problem ? <Said problem={step.problem} /> : null}
      <div className="buttons">
        <button className="main" disabled={starting}>
          Set it up
        </button>
      </div>
    </form>
  );
}
function Confirm({ first }: { first: Step }) {
  const [step, act, busy] = useActionState(confirmFactor, first);
  return (
    <form action={act} className="stack">
      <p>Scan this with your authenticator app, then enter the code it shows.</p>
      <img className="qr" src={step.factor?.qr} alt="Code to scan" width={200} height={200} />
      <p className="muted">
        Can’t scan? Type this in: <code>{step.factor?.secret}</code>
      </p>
      <Field label="Code from the app" {...code} />
      {step.problem ? <Said problem={step.problem} /> : null}
      <div className="buttons">
        <button className="main" disabled={busy}>
          Finish
        </button>
      </div>
    </form>
  );
}
