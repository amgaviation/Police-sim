import { useRouter } from 'expo-router';
import * as Apple from 'expo-apple-authentication';
import { identity, radius } from '@illdoit/shared';
import { useState } from 'react';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend, signInWith } from '@/lib/backend';
import { proof } from '@/lib/human';
import { signInWithApple, signInWithGoogle } from '@/lib/outside-accounts';
import { explain } from '@/lib/problems';
import { useSession } from '@/lib/session';
import { Button, Choice, Choices, TextField } from '@/ui/controls';
import { SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { HumanCheck } from '@/ui/human';
import { useTheme } from '@/ui/theme';
import { Agree } from './agree';
import { CodeStep } from './code-step';
import { FormScreen } from './form';
import { Unreachable } from './unreachable';

export const looksLikeEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text);

/** The stores' reviewers cannot read our demo accounts' email. While an app is in review, those accounts have a fixed code. */
async function codeForReview(email: string, code: string): Promise<string> {
  if (!/^review[\w.-]*@/.test(email) || !email.endsWith(`@${identity.domain}`)) return code;
  const { data } = await backend.functions.invoke<{ token?: string }>('review', {
    body: { email, code },
  });
  return data?.token ?? code;
}

export function SignInScreen() {
  const { session } = useSession();
  const [sentTo, setSentTo] = useState<string>();
  if (session.state === 'member') {
    return session.member.name && session.member.adult && !session.ready ? (
      <NewTerms />
    ) : (
      <AboutYou name={session.member.name ?? ''} />
    );
  }
  if (session.state === 'unreachable') return <Unreachable />;
  if (session.state === 'loading') return <SkeletonRows count={2} label="Loading" />;
  // The check opens over this screen, so it lives inside it: iPhones refuse to open a sheet from under another.
  if (!sentTo) {
    return (
      <>
        <HumanCheck />
        <EmailStep onSent={setSentTo} />
      </>
    );
  }
  return (
    <>
      <HumanCheck />
      <CodeStep
        sentTo={sentTo}
        check={async (token) =>
          (
            await backend.auth.verifyOtp({
              type: 'email',
              email: sentTo,
              token: await codeForReview(sentTo, token),
            })
          ).error
        }
        resend={async () => {
          try {
            return (await backend.auth.signInWithOtp({ email: sentTo, options: await proof() }))
              .error;
          } catch (error) {
            return error instanceof Error ? error : new Error('not_stored');
          }
        }}
        change={{ label: 'Use a different email', onPress: () => setSentTo(undefined) }}
      />
    </>
  );
}

function EmailStep({ onSent }: { onSent: (email: string) => void }) {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const attempt = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
    } catch (error) {
      setProblem(explain(error));
    }
    setBusy(false);
  };
  const send = () => {
    const address = email.trim().toLowerCase();
    if (!looksLikeEmail(address)) {
      setProblem('That email doesn’t look right. Check it for a typo.');
      return;
    }
    void attempt(async () => {
      const { error } = await backend.auth.signInWithOtp({
        email: address,
        options: await proof(),
      });
      if (error) throw error;
      onSent(address);
    });
  };
  return (
    <FormScreen
      title="Sign in or join"
      detail="We’ll email you a code. No password to remember."
      action={<Button label={busy ? 'Sending' : 'Email me a code'} busy={busy} onPress={send} />}
    >
      <TextField
        label="Email"
        value={email}
        onChange={setEmail}
        problem={problem}
        onSubmit={send}
        inputMode="email"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        autoFocus
      />
      {signInWith.apple ? (
        <Apple.AppleAuthenticationButton
          buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            theme.dark
              ? Apple.AppleAuthenticationButtonStyle.WHITE
              : Apple.AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={radius.l}
          style={{ height: 56 }}
          onPress={() => void attempt(signInWithApple)}
        />
      ) : null}
      {signInWith.google ? (
        <Button
          kind="secondary"
          label="Continue with Google"
          disabled={busy}
          onPress={() => void attempt(signInWithGoogle)}
        />
      ) : null}
    </FormScreen>
  );
}

/** Shown once to someone who joined under an earlier version. */
function NewTerms() {
  const router = useRouter();
  const { session, refresh } = useSession();
  const { act, busy, problem } = useAct();
  const [agreed, setAgreed] = useState(false);
  return (
    <FormScreen
      title="Our terms changed"
      detail="Read what’s new. You need to agree before you post, book, or take a job."
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            label={busy ? 'Saving' : 'Agree'}
            busy={Boolean(busy)}
            disabled={!agreed}
            onPress={() =>
              void act('agree', () =>
                ask('agree', { seen: session.state === 'member' ? session.terms.member : '' }),
              ).then(async (ok) => {
                await refresh();
                if (ok && router.canGoBack()) router.back();
              })
            }
          />
        </>
      }
    >
      <Agree
        show={['terms', 'privacy']}
        label="I agree to the new terms"
        agreed={agreed}
        onChange={setAgreed}
      />
    </FormScreen>
  );
}

function AboutYou({ name: known }: { name: string }) {
  const router = useRouter();
  const { session, refresh } = useSession();
  const [name, setName] = useState(known);
  const [adult, setAdult] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/you');
  };
  if (session.state === 'member' && session.ready) {
    return (
      <FormScreen
        title={`You’re in, ${known}`}
        detail="Look around, post a job, or offer to do one."
        action={<Button label="Done" onPress={leave} />}
      >
        {session.member.phone ? null : (
          <Text color="muted">
            Before you post or take a job, add your phone number under You. Nobody else sees it.
          </Text>
        )}
      </FormScreen>
    );
  }
  const save = async () => {
    if (session.state !== 'member') return;
    const shown = name.trim();
    if (shown.length < 2) {
      setProblem('Use at least two letters.');
      return;
    }
    setBusy(true);
    setProblem(undefined);
    const named = await backend
      .from('profiles')
      .update({ display_name: shown })
      .eq('user_id', session.member.id);
    const confirmed =
      named.error ?? (await backend.rpc('agree', { seen: session.terms.member })).error;
    if (confirmed) setProblem(explain(confirmed));
    else await refresh();
    setBusy(false);
  };
  return (
    <FormScreen
      title="What should people call you?"
      detail="First name and last initial works well. This is what others see."
      action={
        <Button
          label={busy ? 'Saving' : 'Continue'}
          busy={busy}
          disabled={!adult || !agreed}
          onPress={() => void save()}
        />
      }
    >
      <TextField
        label="Name"
        value={name}
        onChange={setName}
        problem={problem}
        maxLength={40}
        autoComplete="name"
        textContentType="nickname"
        autoCapitalize="words"
        autoFocus
      />
      <Choices many label="Age">
        <Choice label="I’m 18 or older" selected={adult} onPress={() => setAdult(!adult)} />
      </Choices>
      <Agree
        show={['terms', 'privacy']}
        label="I agree to the terms"
        agreed={agreed}
        onChange={setAgreed}
      />
    </FormScreen>
  );
}
