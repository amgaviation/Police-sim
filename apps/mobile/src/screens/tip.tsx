import { space } from '@illdoit/shared';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { changed } from '@/lib/changes';
import { useGate } from '@/lib/gate';
import { useJob } from '@/lib/jobs';
import { useCards } from '@/lib/money';
import { usd } from '@/lib/words';
import { Button, Choice, Choices, MoneyField } from '@/ui/controls';
import { Message, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { PayWith } from './cards';
import { FormScreen, Page } from './form';

export function TipScreen({ job: id }: { job: string }) {
  const router = useRouter();
  const { me } = useGate();
  const view = useJob(id, me);
  const cards = useCards();
  const { act, busy, problem, setProblem } = useAct();
  // One ID for this amount, so a second tap or a resend never tips twice.
  const [tip, setTip] = useState({ id: randomUUID(), cents: null as number | null, own: false });
  const job = view.data?.job;
  if (!job) {
    return (
      <Page>
        {view.problem ? (
          <Message
            title="We can’t load this job"
            detail={view.problem}
            action={{ label: 'Try again', onPress: view.again }}
          />
        ) : (
          <SkeletonRows count={2} label="Loading the job" />
        )}
      </Page>
    );
  }
  const name = view.data?.people[job.worker_id ?? '']?.name ?? 'them';
  const card = cards.data?.some((c) => c.chosen);
  const pick = (cents: number | null, own: boolean) => {
    setTip({ id: randomUUID(), cents, own });
    setProblem(undefined);
  };
  const price = job.price_cents ?? 0;
  // Whole dollars near a tenth, a sixth, and a fifth of the price, and never less than $2.
  const amounts = [
    ...new Set([10, 15, 20].map((p) => Math.max(200, Math.round((price * p) / 10_000) * 100))),
  ];
  const send = async () => {
    if (!card) {
      router.push('/card');
      return;
    }
    const { cents } = tip;
    if (cents === null || cents < 100) {
      setProblem('Pick an amount. The least is $1.');
      return;
    }
    if (await act('tip', () => ask('tip_job', { new_id: tip.id, job: id, cents }))) {
      changed.tell();
      router.dismissTo({ pathname: '/job/[id]', params: { id } });
    }
  };
  return (
    <FormScreen
      title={`Tip ${name}?`}
      detail="All of it goes to them. We don’t take a share."
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            label={
              busy
                ? 'Sending'
                : card === false
                  ? 'Add a card first'
                  : tip.cents
                    ? `Tip ${usd(tip.cents)}`
                    : 'Tip'
            }
            busy={Boolean(busy)}
            onPress={() => void send()}
          />
        </>
      }
    >
      <View style={{ gap: space.m }}>
        <Choices label="Tip">
          {amounts.map((cents) => (
            <Choice
              key={cents}
              label={usd(cents)}
              selected={!tip.own && tip.cents === cents}
              onPress={() => pick(cents, false)}
            />
          ))}
          <Choice label="Other" selected={tip.own} onPress={() => pick(null, true)} />
        </Choices>
        {tip.own ? (
          <MoneyField label="Your tip" value={tip.cents} onChange={(cents) => pick(cents, true)} />
        ) : null}
        <PayWith cards={cards} />
      </View>
    </FormScreen>
  );
}
