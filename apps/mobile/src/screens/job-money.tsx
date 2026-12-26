import { radius, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { extra as build } from '@/lib/backend';
import { confirmWithBank } from '@/lib/card-sheet';
import { changed } from '@/lib/changes';
import type { Job, JobView } from '@/lib/jobs';
import {
  earnsWords,
  paysWords,
  problemWords,
  total,
  useCards,
  type Extra,
  type Part,
} from '@/lib/money';
import { moment } from '@/lib/time';
import { usd } from '@/lib/words';
import { wallet } from '@/lib/wallet';
import { Bill } from '@/ui/bill';
import { Button } from '@/ui/controls';
import { Section } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { PayWith } from './cards';

const nameOf = (part: Part) =>
  part.kind === 'tip' ? 'Tip' : part.kind === 'fee' ? 'Cancellation fee' : part.title || 'The job';

function Box({ children, loud = false }: { children: ReactNode; loud?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        gap: space.m,
        padding: space.l,
        borderRadius: radius.l,
        borderWidth: loud ? 2 : 1,
        borderColor: loud ? theme.danger : theme.line,
        backgroundColor: theme.raised,
      }}
    >
      {children}
    </View>
  );
}

/** A payment that failed, why, and the way out of it. Shown first, because the job waits on it. */
export function PaymentProblem({ job, view }: { job: Job; view: JobView }) {
  const cards = useCards();
  const { act, busy, problem } = useAct();
  const part = view.money.find((p) => p.pays === 'problem');
  if (!part?.payment_id) return null;
  const payment = part.payment_id;
  const why = part.problem ?? 'declined';
  const bank = why === 'authenticate';
  const again = () =>
    act('retry', async () => {
      if (!bank) {
        await ask('retry_payment', { payment });
        return;
      }
      const started = await wallet<{ secret: string; method: string | null }>({
        do: 'confirm',
        payment,
      });
      if (build.stripe && !(await confirmWithBank(started))) return;
      const { ready } = await wallet<{ ready: boolean }>({ do: 'confirmed', payment });
      if (!ready) throw new Error('bank_not_confirmed');
    }).then((ok) => ok && changed.tell());
  return (
    <Box loud>
      <View style={{ gap: space.xs }}>
        <Text heading kind="heading" announce="Your payment didn’t go through">
          Your payment didn’t go through
        </Text>
        <Text>
          {problemWords[why]} {nameOf(part)} is {usd(part.cents)}.
          {['booked', 'en_route'].includes(job.state)
            ? ' Nobody will start until this is fixed.'
            : ''}
        </Text>
      </View>
      <PayWith cards={cards} />
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      <Button
        small
        label={busy ? 'Checking' : bank ? 'Confirm with your bank' : 'Try the payment again'}
        busy={busy === 'retry'}
        onPress={() => void again()}
      />
      {part.kind === 'tip' ? (
        <Button
          small
          kind="secondary"
          label="Never mind the tip"
          busy={busy === 'drop'}
          onPress={() =>
            void act('drop', () => ask('drop_tip', { payment })).then((ok) => ok && changed.tell())
          }
        />
      ) : null}
    </Box>
  );
}

/** Something the worker wants to add. Nothing is charged unless the customer says yes. */
export function ExtraAsked({
  extra,
  name,
  again,
}: {
  extra: Extra;
  name: string;
  again: () => void;
}) {
  const cards = useCards();
  const { act, busy, problem } = useAct();
  const answer = (approve: boolean) =>
    void act(approve ? 'yes' : 'no', () =>
      ask('answer_extra', { extra: extra.id, approve, seen_total: extra.cents }),
    ).then(again);
  return (
    <Box>
      <View style={{ gap: space.xs }}>
        <Text kind="strong" color="accent" announce={`${name} asks to add something`}>
          {name} asks to add something
        </Text>
        <Text heading kind="heading">
          {extra.title} for {usd(extra.cents)}
        </Text>
        {extra.reason ? <Text>{extra.reason}</Text> : null}
        <Text kind="detail" color="muted">
          Your price stays the same if you say no.
        </Text>
      </View>
      <PayWith cards={cards} />
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      <Button
        small
        label={busy === 'yes' ? 'Adding' : `Add it for ${usd(extra.cents)}`}
        busy={busy === 'yes'}
        onPress={() => answer(true)}
      />
      <Button
        small
        kind="secondary"
        label="No thanks"
        busy={busy === 'no'}
        onPress={() => answer(false)}
      />
    </Box>
  );
}

/** What the customer pays, line by line, and where each payment stands. */
export function JobPrice({ job, view }: { job: Job; view: JobView }) {
  const router = useRouter();
  const parts = view.money;
  if (parts.length === 0) return null;
  const back = parts.reduce((sum, p) => sum + p.refunded_cents, 0);
  const unsent = parts.reduce((sum, p) => sum + p.unsent_cents, 0);
  const paid = parts.some((p) => p.pays === 'paid');
  const allPaid = parts.length > 1 && parts.every((p) => p.pays === 'paid');
  return (
    <Section title={paid ? 'What you paid' : 'What you pay'}>
      <Bill
        lines={[
          ...parts.map((part, i) => ({
            what: nameOf(part),
            amount: usd(part.cents),
            note:
              // The whole job carries it, or the first stage.
              i === 0 && ['whole', 'stage'].includes(part.kind) && job.fee_cents > 0
                ? `Includes a ${usd(job.fee_cents)} service fee. ${paysWords(part, job.time_zone)}`
                : allPaid
                  ? undefined
                  : paysWords(part, job.time_zone),
            bad: part.pays === 'problem',
          })),
          ...(back > 0 ? [{ what: 'Sent back to you', amount: `−${usd(back)}` }] : []),
          ...(unsent > 0
            ? [
                {
                  what: 'We still owe you',
                  amount: `−${usd(unsent)}`,
                  note: 'Your bank didn’t take it. We’re sorting it out',
                },
              ]
            : []),
        ]}
        total={
          parts.length > 1 || back + unsent > 0
            ? { what: 'Total', amount: usd(total(parts) - back - unsent) }
            : undefined
        }
      />
      {paid ? (
        <Button
          small
          kind="secondary"
          label="See the receipt"
          onPress={() => router.push({ pathname: '/receipt/[job]', params: { job: job.id } })}
        />
      ) : null}
    </Section>
  );
}

/** What the worker keeps, line by line, after our share. */
export function JobEarnings({ job, view }: { job: Job; view: JobView }) {
  const router = useRouter();
  const parts = view.money.filter((p) => p.worker_cents !== null);
  const [first] = parts;
  if (!first) return null;
  // Said once under the total when it's true of every line.
  const same = parts.length > 1 && new Set(parts.map(earnsWords)).size === 1;
  const waiting = parts.some((p) => p.worker_state === 'needs_account');
  const sum = parts
    .filter((p) => p.pays !== 'cancelled')
    .reduce((all, p) => all + (p.worker_cents ?? 0), 0);
  return (
    <Section
      title={job.state === 'completed' ? 'What you made' : 'What you’ll make'}
      detail="After our share. Tips are all yours."
    >
      <Bill
        lines={parts.map((part) => ({
          what: nameOf(part),
          amount: usd(part.worker_cents ?? 0),
          note: same ? undefined : earnsWords(part),
          bad: part.pays === 'problem',
        }))}
        total={
          parts.length > 1
            ? { what: 'Total', amount: usd(sum), note: same ? earnsWords(first) : undefined }
            : undefined
        }
      />
      {waiting ? (
        <Button small label="Set up your payouts" onPress={() => router.push('/payouts')} />
      ) : null}
    </Section>
  );
}

/** The worker's side of extras: ask for one, or see how the last one went. */
export function Adding({
  job,
  view,
  name,
  again,
}: {
  job: Job;
  view: JobView;
  name: string;
  again: () => void;
}) {
  const router = useRouter();
  const { act, busy, problem } = useAct();
  const asked = view.extras.find((x) => x.state === 'asked');
  const last = view.extras.at(-1);
  return (
    <Section
      title="Need to add something?"
      detail="More work, more time, or parts. They approve the price first."
    >
      {asked ? (
        <>
          <Text>
            Waiting for {name} to answer: {asked.title} for {usd(asked.cents)}
          </Text>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            small
            kind="secondary"
            label="Take it back"
            busy={busy === 'back'}
            onPress={() =>
              void act('back', () => ask('take_back_extra', { extra: asked.id })).then(again)
            }
          />
        </>
      ) : (
        <>
          {last?.state === 'declined' ? (
            <Text>
              {name} said no to {last.title}. The rest of the job stays the same.
            </Text>
          ) : null}
          <Button
            small
            kind="secondary"
            label="Ask to add something"
            onPress={() => router.push({ pathname: '/extra/[job]', params: { job: job.id } })}
          />
        </>
      )}
    </Section>
  );
}

const stageWords = {
  planned: 'Not started',
  submitted: 'Done, waiting to be approved',
  fixing: 'Being fixed',
  approved: 'Approved',
  cancelled: 'Cancelled',
};

/** Longer work, stage by stage. Each is handed in, approved, and paid on its own. */
export function Stages({
  job,
  view,
  mine,
  again,
}: {
  job: Job;
  view: JobView;
  mine: 'customer' | 'worker';
  again: () => void;
}) {
  const { act, busy, problem } = useAct();
  const stages = view.money.filter((p) => p.kind === 'stage');
  if (stages.length === 0 || job.state === 'cancelled' || job.state === 'completed') return null;
  const working = job.state === 'in_progress';
  const next = stages.find((p) => p.part_state === 'planned');
  const last = stages.at(-1);
  return (
    <Section title="Stages" detail="Each one is approved and paid on its own.">
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      {stages.map((part, i) => {
        const id = part.part_id ?? '';
        const state = part.part_state ?? 'planned';
        const doing = working && part === next;
        return (
          <View key={id} style={{ gap: space.s }}>
            <View
              accessible
              accessibilityLabel={`Stage ${i + 1}, ${part.title}, ${doing ? 'being worked on' : stageWords[state]}`}
            >
              <Text kind="strong">
                {i + 1}. {part.title}
              </Text>
              <Text kind="detail" color="muted">
                {doing ? 'Being worked on' : stageWords[state]}
                {state === 'planned' && !doing && part.starts_at
                  ? `. Starts ${moment(part.starts_at, job.time_zone)}`
                  : ''}
              </Text>
            </View>
            {mine === 'customer' && working && state === 'submitted' ? (
              <Button
                small
                label={`Approve stage ${i + 1}`}
                busy={busy === id}
                onPress={() => void act(id, () => ask('approve_stage', { part: id })).then(again)}
              />
            ) : null}
            {mine === 'worker' && doing && part !== last ? (
              <Button
                small
                label={`Stage ${i + 1} is done`}
                busy={busy === id}
                onPress={() => void act(id, () => ask('submit_stage', { part: id })).then(again)}
              />
            ) : null}
          </View>
        );
      })}
    </Section>
  );
}
