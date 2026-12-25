import { useState } from 'react';
import { feel } from '@/ui/haptics';
import { explain } from '@/lib/problems';
import { Button, TextField } from '@/ui/controls';
import { Text } from '@/ui/text';
import { FormScreen } from './form';

/** Enter the six digits we sent. Used for email and for phone. */
export function CodeStep({
  sentTo,
  check,
  resend,
  change,
}: {
  sentTo: string;
  /** Resolves to an error, or null when the code is right. */
  check: (code: string) => Promise<unknown>;
  resend: () => Promise<unknown>;
  change: { label: string; onPress: () => void };
}) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);

  const submit = async (value: string) => {
    if (busy || value.length < 6) return;
    setBusy(true);
    setProblem(undefined);
    const error = await check(value);
    if (error) {
      feel('refuse');
      setProblem(explain(error));
      setCode('');
    } else feel('confirm');
    setBusy(false);
  };
  const again = async () => {
    setProblem(undefined);
    setResent(false);
    const error = await resend();
    if (error) setProblem(explain(error));
    else setResent(true);
  };

  return (
    <FormScreen
      title="Enter your code"
      detail={`We sent six digits to ${sentTo}. They last 10 minutes.`}
      action={
        <Button
          label={busy ? 'Checking' : 'Continue'}
          busy={busy}
          disabled={code.length < 6}
          onPress={() => void submit(code)}
        />
      }
    >
      <TextField
        label="Six-digit code"
        value={code}
        problem={problem}
        onChange={(next) => {
          const digits = next.replace(/\D/g, '').slice(0, 6);
          setCode(digits);
          if (digits.length === 6) void submit(digits);
        }}
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus
      />
      {resent ? (
        <Text kind="detail" color="muted" announce="New code sent.">
          New code sent.
        </Text>
      ) : null}
      <Button kind="secondary" label="Send a new code" onPress={() => void again()} />
      <Button kind="secondary" label={change.label} onPress={change.onPress} />
    </FormScreen>
  );
}
