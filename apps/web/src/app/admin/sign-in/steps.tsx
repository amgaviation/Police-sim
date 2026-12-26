'use client';

import { useActionState } from 'react';
import { Field, Said } from '@/ui/form';
import { Human } from '@/ui/human';
import { emailCode, type CodeStep } from '@/lib/codes';
import { visitor, type Place } from '@/lib/visitor';
import { confirmFactor, enterCode, startFactor, type Step } from './actions';

const none: Step = {};
const code = {
  name: 'code',
  inputMode: 'numeric',
  autoComplete: 'one-time-code',
  pattern: '[0-9 ]{6,7}',
  required: true,
  autoFocus: true,
} as const;

export function EmailSteps({ siteKey, place }: { siteKey: string | null; place: Place }) {
  const [step, act, busy] = useActionState(
    (_: CodeStep, form: FormData) => emailCode(visitor(place), form),
    {},
  );
  if (step.email) return <EmailCode email={step.email} />;
  return (
    <form action={act} className="stack">
      <Field label="Work email" name="email" type="email" required autoFocus />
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

function EmailCode({ email }: { email: string }) {
  const [step, act, busy] = useActionState(enterCode, none);
  return (
    <form action={act} className="stack">
      <p role="status">If {email} is on the team, a code is on its way there.</p>
      <input type="hidden" name="email" value={email} />
      <Field label="Code from the email" {...code} />
      {step.problem ? <Said problem={step.problem} /> : null}
      <div className="buttons">
        <button className="main" disabled={busy}>
          Sign in
        </button>
        <a className="button" href="/admin/sign-in">
          Use another email
        </a>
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
