import { identity, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';
import { rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { changed } from '@/lib/changes';
import { check, checkProblems, type CheckKind } from '@/lib/checks';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { monthDay } from '@/lib/time';
import { Button } from '@/ui/controls';
import { Message, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { LegalLinks } from './agree';
import { Page, PageTitle } from './form';

const words = {
  identity: {
    title: 'ID check',
    before: 'So people know who’s coming to their door.',
    steps: [
      'Have your driver’s license, state ID, or passport with you.',
      'Take a photo of it, then a selfie. It takes about two minutes.',
      'A company that checks IDs does this on its own page. We keep whether you passed, not your photos or your ID number.',
    ],
    start: 'Start your ID check',
    passed: 'You’re checked. You can take everyday jobs.',
  },
  background: {
    title: 'Background check',
    before: 'Needed for work in people’s homes and with their pets.',
    steps: [
      'You’ll give your details to the company that runs it, on its own page. It asks for your permission first, as the law requires.',
      'Most finish within a few days. Some take longer, depending on the county.',
      'We’re told only whether you’re approved. A record doesn’t rule you out by itself, and you can answer before anything is decided.',
    ],
    start: 'Start your background check',
    passed: 'You’re approved for work in homes and with pets.',
  },
} as const;

const outcomes: Record<CheckKind, [string, string][]> = {
  identity: [
    ['passes', 'Pass'],
    ['blurry', 'Blurry photo'],
    ['other_face', 'Another face'],
    ['changed_mind', 'Stop halfway'],
    ['under_18', 'Under 18'],
  ],
  background: [
    ['clear', 'Clear'],
    ['needs_review', 'Needs a person'],
    ['pre_adverse', 'First notice'],
    ['adverse', 'Final notice'],
    ['disputed', 'Disputed'],
  ],
};

export function CheckScreen({ kind }: { kind: CheckKind }) {
  const router = useRouter();
  const gate = useGate();
  const { act, busy, problem } = useAct();
  const [pretend, setPretend] = useState(false);
  const w = words[kind];
  const {
    data,
    problem: failed,
    again,
  } = useLoad(gate.me && `check:${kind}:${gate.me}`, async () => {
    const [found] = await rows(
      backend
        .from('verifications')
        .select('status, problem, recheck_by, expires_at')
        .eq('user_id', gate.me ?? '')
        .eq('kind', kind),
    );
    return found ?? null;
  });
  if (!gate.ready) {
    return (
      <Page>
        <Message
          title="First, your account"
          detail="You need a name and a phone number before a check."
          action={{ label: 'Continue', onPress: () => gate.pass() }}
        />
      </Page>
    );
  }
  if (data === undefined) {
    return (
      <Page>
        {failed ? (
          <Message
            title="We can’t load your check"
            detail={failed}
            action={{ label: 'Try again', onPress: again }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading your check" />
        )}
      </Page>
    );
  }
  const status = data?.status;
  const face = status === 'passed' && data?.recheck_by;
  const done = status === 'passed' && !face;
  const waiting = status === 'review' || (status === 'pending' && data?.problem !== 'needs_you');
  const final = data?.problem === 'adverse' || data?.problem === 'under_18';
  const start = () =>
    act('start', async () => {
      const { url, fake } = await check<{ url: string | null; fake: boolean }>({
        do: 'start',
        kind,
      });
      if (url) {
        await WebBrowser.openAuthSessionAsync(url, `${identity.scheme}://checked`);
        // The company also tells our server. Asking now shows the answer sooner.
        await check({ do: 'refresh', kind });
      } else if (fake) setPretend(true);
      changed.tell();
      again();
    });
  const said = data?.problem ? checkProblems[data.problem] : undefined;
  return (
    <Page
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          {done || waiting || final ? (
            <Button label="Done" onPress={() => router.back()} />
          ) : (
            <Button
              label={busy === 'start' ? 'Opening' : face ? 'Show it’s still you' : w.start}
              busy={busy === 'start'}
              onPress={() => void start()}
            />
          )}
        </>
      }
    >
      {failed ? <StaleNote /> : null}
      <PageTitle
        title={w.title}
        detail={
          done
            ? w.passed
            : face
              ? `Quick check: show us it’s still you by ${monthDay(data.recheck_by ?? '')}, so nobody else can work under your name. You can keep working until then.`
              : w.before
        }
      />
      {done && data?.expires_at ? (
        <Text color="muted">Good until {monthDay(data.expires_at)}. We’ll remind you.</Text>
      ) : null}
      {said && !done ? (
        <Text kind="strong" announce={said}>
          {said}
        </Text>
      ) : status === 'pending' && waiting ? (
        <Text kind="strong">We’re waiting to hear back. We’ll email you.</Text>
      ) : null}
      {done || waiting || final ? null : (
        <View style={{ gap: space.m }}>
          {w.steps.map((step) => (
            <Text key={step}>{step}</Text>
          ))}
        </View>
      )}
      {pretend ? (
        <Section
          title="Test check"
          detail="This build has no real company behind it. Pick what happens."
        >
          <View style={{ gap: space.s }}>
            {outcomes[kind].map(([outcome, label]) => (
              <Button
                key={outcome}
                small
                kind="secondary"
                label={label}
                busy={busy === outcome}
                onPress={() =>
                  void act(outcome, () => check({ do: 'fake', kind, outcome })).then((ok) => {
                    if (!ok) return;
                    setPretend(false);
                    changed.tell();
                    again();
                  })
                }
              />
            ))}
          </View>
        </Section>
      ) : null}
      <LegalLinks show={['privacy']} />
    </Page>
  );
}
