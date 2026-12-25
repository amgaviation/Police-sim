import { useRouter } from 'expo-router';
import { useState } from 'react';
import { backend } from '@/lib/backend';
import { explain, needsSignIn } from '@/lib/problems';
import { useSession } from '@/lib/session';
import { Button, TextField } from '@/ui/controls';
import { CodeStep } from './code-step';
import { FormScreen } from './form';
import { Unreachable } from './unreachable';

const usDigits = (text: string) => text.replace(/\D/g, '').replace(/^1/, '');

async function sendTo(phone: string) {
  const allowed = await backend.rpc('allow_contact_change');
  if (allowed.error) return allowed.error;
  return (await backend.auth.updateUser({ phone: `+1${phone}` })).error;
}
export function PhoneScreen() {
  const router = useRouter();
  const { session, refresh } = useSession();
  const [typed, setTyped] = useState('');
  const [sentTo, setSentTo] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);

  if (session.state === 'unreachable') return <Unreachable />;
  if (session.state === 'guest') {
    return (
      <FormScreen
        title="Sign in first"
        detail="Your phone number belongs to your account."
        action={<Button label="Sign in" onPress={() => router.replace('/sign-in')} />}
      >
        {null}
      </FormScreen>
    );
  }
  if (stale) {
    return (
      <FormScreen
        title="Let’s make sure it’s you"
        detail="Changing your phone number needs a fresh sign-in. We’ll email you a code."
        action={
          <Button
            label="Sign in again"
            onPress={() => {
              void backend.auth.signOut({ scope: 'local' }).then(() => router.replace('/sign-in'));
            }}
          />
        }
      >
        {null}
      </FormScreen>
    );
  }
  if (sentTo) {
    return (
      <CodeStep
        sentTo={`(${sentTo.slice(0, 3)}) ${sentTo.slice(3, 6)}-${sentTo.slice(6)}`}
        check={async (token) => {
          const { error } = await backend.auth.verifyOtp({
            type: 'phone_change',
            phone: `+1${sentTo}`,
            token,
          });
          if (error) return error;
          await refresh();
          if (router.canGoBack()) router.back();
          else router.replace('/you');
          return null;
        }}
        resend={async () => {
          const error = await sendTo(sentTo);
          if (!needsSignIn(error)) return error;
          setStale(true);
          return null;
        }}
        change={{ label: 'Use a different number', onPress: () => setSentTo(undefined) }}
      />
    );
  }
  const send = async () => {
    const phone = usDigits(typed);
    if (phone.length !== 10) {
      setProblem('Enter a 10-digit US mobile number.');
      return;
    }
    setBusy(true);
    setProblem(undefined);
    const error = await sendTo(phone);
    if (needsSignIn(error)) setStale(true);
    else if (error) setProblem(explain(error));
    else setSentTo(phone);
    setBusy(false);
  };
  return (
    <FormScreen
      title="Add your phone number"
      detail="We’ll text you a code. Other people never see your number."
      action={
        <Button
          label={busy ? 'Sending' : 'Text me a code'}
          busy={busy}
          onPress={() => void send()}
        />
      }
    >
      <TextField
        label="US mobile number"
        value={typed}
        onChange={setTyped}
        problem={problem}
        onSubmit={() => void send()}
        inputMode="tel"
        autoComplete="tel"
        textContentType="telephoneNumber"
        autoFocus
      />
    </FormScreen>
  );
}
