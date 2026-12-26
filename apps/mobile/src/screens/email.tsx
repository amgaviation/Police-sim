import { useRouter } from 'expo-router';
import { useState } from 'react';
import { backend } from '@/lib/backend';
import { explain, needsSignIn } from '@/lib/problems';
import { useSession } from '@/lib/session';
import { Button, TextField } from '@/ui/controls';
import { CodeStep } from './code-step';
import { FormScreen } from './form';
import { looksLikeEmail } from './sign-in';
import { SignInAgain } from './sign-in-again';

async function sendTo(email: string) {
  const allowed = await backend.rpc('allow_contact_change');
  if (allowed.error) return allowed.error;
  return (await backend.auth.updateUser({ email })).error;
}

/** A new email needs a code from the old address and one from the new one, so nobody can take an account by either alone. */
export function EmailScreen() {
  const router = useRouter();
  const { session, refresh } = useSession();
  const [typed, setTyped] = useState('');
  const [next, setNext] = useState<string>();
  const [oldDone, setOldDone] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = session.state === 'member' ? session.member.email : '';

  if (stale) return <SignInAgain why="Changing your email needs a fresh sign-in." />;
  if (next) {
    const sentTo = oldDone ? next : now;
    return (
      <CodeStep
        key={sentTo}
        sentTo={sentTo}
        check={async (token) => {
          const { error } = await backend.auth.verifyOtp({
            type: 'email_change',
            email: sentTo,
            token,
          });
          if (error) return error;
          if (!oldDone) {
            setOldDone(true);
            return null;
          }
          await backend.auth.refreshSession();
          await refresh();
          router.back();
          return null;
        }}
        resend={async () => {
          const error = await sendTo(next);
          if (!needsSignIn(error)) {
            // Sending again starts over: both addresses get a new code.
            if (!error) setOldDone(false);
            return error;
          }
          setStale(true);
          return null;
        }}
        change={{
          label: 'Use a different email',
          onPress: () => {
            setNext(undefined);
            setOldDone(false);
          },
        }}
      />
    );
  }
  const send = async () => {
    const email = typed.trim().toLowerCase();
    if (!looksLikeEmail(email)) {
      setProblem('That email doesn’t look right. Check it for a typo.');
      return;
    }
    if (email === now) {
      setProblem('That’s the email you have now.');
      return;
    }
    setBusy(true);
    setProblem(undefined);
    const error = await sendTo(email);
    if (needsSignIn(error)) setStale(true);
    else if (error) setProblem(explain(error));
    else setNext(email);
    setBusy(false);
  };
  return (
    <FormScreen
      title="Change your email"
      detail={`You use ${now} now. We’ll send a code there and another to the new one, so you’ll need to open both.`}
      action={
        <Button
          label={busy ? 'Sending' : 'Send the codes'}
          busy={busy}
          onPress={() => void send()}
        />
      }
    >
      <TextField
        label="New email"
        value={typed}
        onChange={setTyped}
        problem={problem}
        onSubmit={() => void send()}
        inputMode="email"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        autoFocus
      />
    </FormScreen>
  );
}
