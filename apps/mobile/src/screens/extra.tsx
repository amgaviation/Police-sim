import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { useGate } from '@/lib/gate';
import { useJob } from '@/lib/jobs';
import { useDraft } from '@/lib/saved';
import { usd } from '@/lib/words';
import { Button, MoneyField, TextField } from '@/ui/controls';
import { Message, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { FormScreen, Page } from './form';

/** A worker asks to add work, with its own price. The customer has to say yes first. */
export function ExtraScreen({ job: id }: { job: string }) {
  const router = useRouter();
  const { me } = useGate();
  const view = useJob(id, me);
  const { act, busy, problem, setProblem } = useAct();
  const { value, change, clear, ready } = useDraft(`extra:${id}`, {
    id: randomUUID(),
    title: '',
    reason: '',
    cents: null as number | null,
  });
  const job = view.data?.job;
  if (!job || !ready) {
    return (
      <Page>
        {view.problem ? (
          <Message
            title="We can’t load this job"
            detail={view.problem}
            action={{ label: 'Try again', onPress: view.again }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading the job" />
        )}
      </Page>
    );
  }
  const name = view.data?.people[job.customer_id]?.name ?? 'Your customer';
  const { cents } = value;
  const share = view.data?.money.find((p) => p.kind !== 'tip')?.commission_bps ?? null;
  const keep =
    cents === null || share === null ? null : cents - Math.round((cents * share) / 10_000);
  // Changing what is asked makes it a new question, so the server never mistakes it for the last one.
  const edit = (next: Partial<typeof value>) => {
    change({ id: randomUUID(), ...next });
    setProblem(undefined);
  };
  const send = async () => {
    if (value.title.trim().length < 3) {
      setProblem('Say what you’d add, in a few words.');
      return;
    }
    if (cents === null || cents < 500) {
      setProblem('The price has to be at least $5.');
      return;
    }
    const done = await act('send', () =>
      ask('ask_for_more', {
        new_id: value.id,
        job: id,
        title: value.title.trim(),
        reason: value.reason.trim(),
        cents,
      }),
    );
    if (!done) return;
    await clear().catch(() => undefined);
    router.dismissTo({ pathname: '/job/[id]', params: { id } });
  };
  return (
    <FormScreen
      title="Add something to this job"
      detail={`${name} sees the price and decides. Don’t start on it until they say yes.`}
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : keep !== null ? (
            <Text kind="detail" color="muted">
              You keep {usd(keep)} after our {(share ?? 0) / 100}%
            </Text>
          ) : null}
          <Button
            label={busy ? 'Sending' : cents === null ? 'Ask them' : `Ask to add ${usd(cents)}`}
            busy={Boolean(busy)}
            onPress={() => void send()}
          />
        </>
      }
    >
      <TextField
        label="What would you add?"
        hint="Haul away the old fence"
        value={value.title}
        onChange={(title) => edit({ title })}
        maxLength={60}
        autoCapitalize="sentences"
      />
      <MoneyField label="Price" value={cents} onChange={(next) => edit({ cents: next })} />
      <TextField
        label="Why it’s needed (optional)"
        value={value.reason}
        onChange={(reason) => edit({ reason })}
        lines={3}
        maxLength={500}
        autoCapitalize="sentences"
      />
    </FormScreen>
  );
}
