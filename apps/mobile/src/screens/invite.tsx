import { useRouter } from 'expo-router';
import Share2 from 'lucide-react-native/icons/share-2';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { identity } from '@illdoit/shared';
import { ask, rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend, site } from '@/lib/backend';
import { useSettings } from '@/lib/catalog';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { useSaved } from '@/lib/saved';
import { count, usd } from '@/lib/words';
import { Button, TextField } from '@/ui/controls';
import { Message, Section, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { Page, PageTitle } from './form';

/** Bring a neighbor. The reward shows only while the owner has one switched on. */
export function InviteScreen({
  from,
}: {
  /** The code in the link they opened. */ from?: string | undefined;
}) {
  const { me, pass } = useGate();
  const router = useRouter();
  const saved = useSaved();
  const settings = useSettings().data;
  const { act, busy, problem } = useAct();
  const [typed, setTyped] = useState<string>();
  const {
    data,
    problem: failed,
    again,
  } = useLoad(me && `invite:${me}`, async () => {
    const [[mine], rewards] = await Promise.all([
      ask('my_invite'),
      rows(backend.from('rewards').select('cents, sent_at')),
    ]);
    return { mine, rewards };
  });
  if (!me) {
    return (
      <Page>
        <Message
          title="Sign in to invite people"
          detail={
            saved.invite
              ? 'We saved the invite you opened. It’s used once you’ve joined.'
              : 'Your invite link comes with your account.'
          }
          action={{ label: 'Sign in or join', onPress: () => pass() }}
        />
      </Page>
    );
  }
  const reward = settings?.referral_reward_cents ?? 0;
  if (!data?.mine || !settings) {
    return (
      <Page>
        {failed ? (
          <Message
            title="We can’t load your invite"
            detail={failed}
            action={{ label: 'Try again', onPress: again }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading your invite" />
        )}
      </Page>
    );
  }
  const { code, joined, can_use } = data.mine;
  const by = data.mine.by_name as string | null;
  const link = site(`join/${code}`);
  const code_typed = typed ?? from ?? saved.invite ?? '';
  const waiting = data.rewards.filter((r) => !r.sent_at).reduce((sum, r) => sum + r.cents, 0);
  const paid = data.rewards.filter((r) => r.sent_at).reduce((sum, r) => sum + r.cents, 0);
  return (
    <Page
      action={
        <Button
          icon={Share2}
          label="Send an invite"
          onPress={() =>
            void Share.share({
              message: `I use ${identity.name} to get things done around the house. Join with my link: ${link}`,
            })
          }
        />
      }
    >
      <PageTitle
        title={reward ? `Give ${usd(reward)}, get ${usd(reward)}` : 'Bring a neighbor'}
        detail={
          reward
            ? 'Once someone you invite has their first job done and paid for, you each get it back on a card you paid with.'
            : 'More people on the block means more hands when you need one.'
        }
      />
      <View accessible accessibilityLabel={`Your code is ${code.split('').join(' ')}`}>
        <Text kind="detail" color="muted">
          Your code
        </Text>
        <Text kind="hero" selectable>
          {code.slice(0, 4)}-{code.slice(4)}
        </Text>
      </View>
      {reward ? (
        <Text kind="detail" color="muted">
          For people new to the app, one for each person and card. Up to{' '}
          {count(settings.referral_most, 'reward')} a year. It counts once their job is past the
          time for problems, and it goes back to your card after a paid job of your own.
        </Text>
      ) : null}
      {joined > 0 || by || waiting || paid ? (
        <Section title="So far">
          {joined > 0 ? (
            <Text>{count(joined, 'person has', 'people have')} joined with it.</Text>
          ) : null}
          {waiting ? <Text>{usd(waiting)} is waiting for your next paid job.</Text> : null}
          {paid ? <Text>{usd(paid)} went back to your card.</Text> : null}
          {by ? <Text>{by} invited you.</Text> : null}
        </Section>
      ) : null}
      {can_use ? (
        <Section title="Did someone invite you?">
          <TextField
            label="Their code"
            value={code_typed}
            onChange={setTyped}
            problem={problem}
            maxLength={12}
            autoCapitalize="characters"
          />
          <Button
            small
            kind="secondary"
            label={busy ? 'Checking' : 'Use this code'}
            busy={Boolean(busy)}
            disabled={code_typed.trim().length < 8}
            onPress={() =>
              void act('use', () => ask('use_invite', { code: code_typed })).then((ok) => {
                if (!ok) return;
                saved.keepInvite(null);
                again();
              })
            }
          />
        </Section>
      ) : null}
      {router.canGoBack() ? null : (
        <Button kind="secondary" label="Back to the block" onPress={() => router.replace('/')} />
      )}
    </Page>
  );
}
