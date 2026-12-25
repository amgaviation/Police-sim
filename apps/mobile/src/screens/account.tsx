import { iconSize } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Download from 'lucide-react-native/icons/download';
import LogOut from 'lucide-react-native/icons/log-out';
import Mail from 'lucide-react-native/icons/mail';
import Phone from 'lucide-react-native/icons/phone';
import UserX from 'lucide-react-native/icons/user-x';
import { useState } from 'react';
import { View } from 'react-native';
import { stopSharing } from '@/lib/arrive';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { useSettings } from '@/lib/catalog';
import { changed } from '@/lib/changes';
import { needsSignIn } from '@/lib/problems';
import { useSession } from '@/lib/session';
import { shareFile } from '@/lib/share-file';
import { count } from '@/lib/words';
import { Button, Choice, Choices } from '@/ui/controls';
import { ListRow, Message, Section, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { LegalLinks } from './agree';
import { FormScreen, Page, PageTitle } from './form';
import { SignInAgain } from './sign-in-again';
import { Unreachable } from './unreachable';

/** How you sign in, a copy of your data, and closing the account. */
export function AccountScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useSession();
  const { act, busy, problem } = useAct();
  const [stale, setStale] = useState(false);
  if (stale) return <SignInAgain why="Your data needs a fresh sign-in." />;
  if (session.state === 'unreachable') return <Unreachable />;
  if (session.state !== 'member') {
    return (
      <Page>
        {session.state === 'guest' ? (
          <Message
            title="Sign in first"
            detail="Your account is behind your email."
            action={{ label: 'Sign in or join', onPress: () => router.replace('/sign-in') }}
          />
        ) : (
          <SkeletonRows count={4} label="Loading your account" />
        )}
      </Page>
    );
  }
  const { member } = session;
  const icon = { size: iconSize.control, color: theme.ink };
  const download = () =>
    act('data', async () => {
      try {
        const data = await ask('my_data');
        await shareFile('my-data.json', JSON.stringify(data, null, 2), 'application/json');
      } catch (error) {
        if (!needsSignIn(error)) throw error;
        setStale(true);
      }
    });
  return (
    <Page>
      <PageTitle title="Your account" />
      {problem ? (
        <Text color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      <Section title="Signing in">
        <View>
          <ListRow
            leading={<Mail {...icon} />}
            title="Email"
            detail={member.email}
            label={`Email, ${member.email}. Change it`}
            onPress={() => router.push('/email')}
          />
          <ListRow
            leading={<Phone {...icon} />}
            title="Phone number"
            detail={member.phone ? `Ends in ${member.phone.slice(-4)}` : 'Not added yet'}
            label={
              member.phone
                ? `Phone number, ends in ${member.phone.slice(-4)}. Change it`
                : 'Add your phone number'
            }
            onPress={() => router.push('/phone')}
          />
          <ListRow
            leading={<LogOut {...icon} />}
            title="Sign out everywhere"
            detail="Every phone and browser, including this one"
            label="Sign out everywhere, on every phone and browser"
            onPress={() =>
              void act('out', async () => {
                await stopSharing().catch(() => undefined);
                const { error } = await backend.auth.signOut({ scope: 'global' });
                if (error) throw error;
                router.dismissTo('/you');
              })
            }
          />
        </View>
      </Section>
      <Section title="Your data">
        <View>
          <ListRow
            leading={<Download {...icon} />}
            title={busy === 'data' ? 'Getting your data' : 'Get a copy of your data'}
            detail="Your jobs, messages, payments, and everything else, in one file"
            label="Get a copy of your data"
            onPress={() => void download()}
          />
          {member.closingAt ? null : (
            <ListRow
              leading={<UserX {...icon} />}
              title="Delete your account"
              detail="Erases what we have about you"
              label="Delete your account"
              onPress={() => router.push('/delete')}
            />
          )}
        </View>
      </Section>
      <Section title="The fine print">
        <LegalLinks show={['terms', 'privacy', 'cancellation', 'worker-agreement']} />
      </Section>
    </Page>
  );
}

export function DeleteScreen() {
  const router = useRouter();
  const { refresh } = useSession();
  const { act, busy, problem } = useAct();
  const settings = useSettings().data;
  const [sure, setSure] = useState(false);
  const [stale, setStale] = useState(false);
  const days = settings?.deletion_wait_days ?? 7;
  if (stale) return <SignInAgain why="Deleting your account needs a fresh sign-in." />;
  const go = () =>
    act('close', async () => {
      try {
        await ask('close_account');
      } catch (error) {
        if (!needsSignIn(error)) throw error;
        setStale(true);
        return;
      }
      changed.tell();
      await refresh();
      router.dismissTo('/you');
    });
  return (
    <FormScreen
      title="Delete your account?"
      detail={`You have ${count(days, 'day')} to change your mind. After that it can’t be undone.`}
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            kind="danger"
            label={busy ? 'Working on it' : 'Delete my account'}
            busy={Boolean(busy)}
            disabled={!sure}
            onPress={() => void go()}
          />
          <Button kind="secondary" label="Keep it" onPress={() => router.back()} />
        </>
      }
    >
      <Text>
        We erase your name, email, phone number, addresses, photos, messages, cards, and check
        results. Jobs you’ve posted come down now.
      </Text>
      <Text>
        We keep what the law and our payment records need: what each job cost, when it happened, and
        what was paid or refunded. It no longer has your name on it.
      </Text>
      <Text>
        If money is still on its way to you, or a problem or a report about you is still being
        sorted out, we finish that first. Reviews you wrote stay, without your name.
      </Text>
      <Text>
        If your account is on hold or you owe us money, we keep scrambled codes that let us
        recognize you if you come back. The privacy policy says what they’re made from.
      </Text>
      <Text>
        If you have Pro, cancel it in the App Store or Google Play too. We can’t cancel it for you.
      </Text>
      <Choices many label="Confirm">
        <Choice
          label="I understand this can’t be undone"
          selected={sure}
          onPress={() => setSure(!sure)}
        />
      </Choices>
    </FormScreen>
  );
}
