'use client';

import { useActionState, useId, type ReactNode } from 'react';
import { change, openRecord, type Answer } from '@/app/admin/actions';

export function Said({ problem, done }: Answer) {
  return (
    <p role="status" className={problem ? 'problem' : 'done'}>
      {problem ?? done}
    </p>
  );
}

/** One change, with its answer beside it. The buttons say what each choice does. */
export function Change({
  name,
  hidden = {},
  buttons,
  children,
  row = false,
}: {
  name: string;
  hidden?: Record<string, string | number>;
  buttons: { label: string; name?: string; value?: string; kind?: 'main' | 'danger' }[];
  children?: ReactNode;
  row?: boolean;
}) {
  const [answer, act, busy] = useActionState(change, {});
  return (
    <form action={act} className={row ? 'row' : 'stack'}>
      <input type="hidden" name="do" value={name} />
      {Object.entries(hidden).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      {children}
      <div className="buttons">
        {buttons.map((b) => (
          <button
            key={b.label}
            type="submit"
            name={b.name}
            value={b.value}
            className={b.kind}
            disabled={busy}
          >
            {b.label}
          </button>
        ))}
      </div>
      {(answer.problem ?? answer.done) ? <Said {...answer} /> : null}
    </form>
  );
}

export function Field({
  label,
  name,
  ...rest
}: { label: string; name: string } & Omit<React.ComponentProps<'input'>, 'name' | 'id'>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} name={name} autoComplete="off" {...rest} />
    </div>
  );
}
export function Pick({
  label,
  name,
  options,
  ...rest
}: {
  label: string;
  name: string;
  options: [string, string][];
} & Omit<React.ComponentProps<'select'>, 'name' | 'id'>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} name={name} {...rest}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
export const Why = ({ label = 'Why' }: { label?: string }) => (
  <Field label={label} name="note" minLength={10} maxLength={500} required />
);

/** Opening someone's record is written down, with the reason. */
export function AskWhy({ id, what }: { id: string; what: string }) {
  const [answer, act, busy] = useActionState(openRecord, {});
  return (
    <form action={act} className="stack narrow">
      <h1>Open {what}</h1>
      <p className="muted">
        This shows personal details. We write down that you opened it, and why.
      </p>
      <input type="hidden" name="id" value={id} />
      <Field label="Why do you need it?" name="why" minLength={10} maxLength={300} required />
      <div className="buttons">
        <button className="main" disabled={busy}>
          Open
        </button>
      </div>
      {answer.problem ? <Said {...answer} /> : null}
    </form>
  );
}
