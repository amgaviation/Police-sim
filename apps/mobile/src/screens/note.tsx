import { space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { useSettings } from '@/lib/catalog';
import { useGate } from '@/lib/gate';
import { useJob } from '@/lib/jobs';
import { useNow } from '@/lib/now';
import { lateFee } from '@/lib/money';
import { cancelReasons, count, usd } from '@/lib/words';
import { Button, Choice, Choices, Stepper, TextField } from '@/ui/controls';
import { StarPicker } from '@/ui/person';
import { Message, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { FormScreen, Page } from './form';

export const noteKinds = ['cancel', 'fix', 'dispute', 'finish', 'review'] as const;
export type NoteKind = (typeof noteKinds)[number];

/** The moments that need a sentence: cancelling, asking for a fix, reporting a problem, finishing, and reviewing. */
export function NoteScreen({ job: id, kind }: { job: string; kind: NoteKind }) {
  const router = useRouter();
  const { me } = useGate();
  const view = useJob(id, me);
  const settings = useSettings().data;
  const now = useNow(60_000);
  const { act, busy, problem, setProblem } = useAct();
  const [text, setText] = useState('');
  const [stars, setStars] = useState(0);
  const [worked, setWorked] = useState<number>();
  const [reason, setReason] = useState<keyof typeof cancelReasons>();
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
          <SkeletonRows count={3} label="Loading the job" />
        )}
      </Page>
    );
  }
  const customer = job.customer_id === me;
  const them =
    view.data?.people[(customer ? job.worker_id : job.customer_id) ?? '']?.name ?? 'them';
  const booked = job.worker_id !== null;
  // A worker has to have set out, and waited there, before they can say nobody came.
  const from = customer
    ? job.starts_at
    : job.state === 'en_route' && job.starts_at
      ? [job.starts_at, job.state_since].sort((a, b) => Date.parse(a) - Date.parse(b))[1]
      : null;
  const late = from ? now > Date.parse(from) + (settings?.no_show_minutes ?? 15) * 60_000 : false;
  const reasons = (
    booked
      ? customer
        ? ['changed_mind', 'schedule', 'price', 'found_someone', 'safety', 'no_show', 'other']
        : ['schedule', 'unwell', 'price', 'safety', 'no_show', 'other']
      : ['changed_mind', 'found_someone', 'schedule', 'price', 'other']
  ).filter((r) => r !== 'no_show' || late) as (keyof typeof cancelReasons)[];

  const booking = job.hours;
  const hours = worked ?? booking;
  const money = view.data?.money ?? [];
  // After a fix, the hours from the first time stand.
  const again = money.some((p) => p.part_state === 'fixing');
  const unpaid = money.filter(
    (p) => p.kind === 'extra' && p.part_state === 'planned' && p.pays !== 'ready',
  );
  const fee = customer && booked && settings && reason !== 'no_show' ? lateFee(settings, job) : 0;
  const cost = fee > 0 ? `It costs ${usd(fee)}, which goes to them.` : 'You won’t be charged.';

  const words = {
    cancel: {
      title: booked
        ? customer
          ? 'Cancel this booking?'
          : 'Drop this job?'
        : 'Take this job down?',
      detail: booked
        ? customer
          ? `${them} will be told right away. ${cost}`
          : reason === 'no_show'
            ? `This ends the booking. ${them} will be told you went and they weren’t there.`
            : job.booked_by === 'direct'
              ? `This ends the booking. ${them} will be told right away.`
              : `${them} will be told, and the job goes back to other people if there’s time.`
        : 'Nobody will see it anymore. Offers you have go away.',
      label: 'Anything to add? (optional)',
      button: booked ? (customer ? 'Cancel booking' : 'Drop the job') : 'Take it down',
    },
    fix: {
      title: 'What still needs doing?',
      detail: `${them} gets this and can finish the job before you approve it.`,
      label: 'What to fix',
      button: 'Send to them',
    },
    dispute: {
      title: 'What went wrong?',
      detail: customer
        ? 'A person on our team reads this, looks at the photos and messages, and decides what’s fair. That can mean sending back some or all of what you paid.'
        : 'A person on our team reads this, looks at the photos and messages, and decides what’s fair.',
      label: 'Tell us what happened',
      button: 'Report it',
    },
    finish: {
      title: 'All done?',
      detail: `${them} will be asked to look it over and approve it.`,
      label: 'A note about the work (optional)',
      button: 'Mark it done',
    },
    review: {
      title: `How was ${them}?`,
      detail: `They won’t see this until they’ve written theirs, or ${settings?.review_reveal_days ?? 14} days pass.`,
      label: 'What should others know? (optional)',
      button: 'Send review',
    },
  }[kind];

  const send = async () => {
    if (kind === 'cancel' && !reason) {
      setProblem('Pick a reason.');
      return;
    }
    if (kind === 'review' && stars === 0) {
      setProblem('Tap a star first.');
      return;
    }
    const least = kind === 'fix' ? 5 : kind === 'dispute' ? 10 : 0;
    if (text.trim().length < least) {
      setProblem('Add a sentence about what happened.');
      return;
    }
    const note = text.trim() || null;
    const done = await act('send', () => {
      switch (kind) {
        case 'cancel':
          return ask('cancel_job', { job: id, reason: reason ?? '', note });
        case 'fix':
          return ask('request_fix', { job: id, note });
        case 'dispute':
          return ask('dispute_job', { job: id, note });
        case 'finish':
          return ask('submit_job', { job: id, note, worked: again ? null : hours });
        case 'review':
          return ask('leave_review', { job: id, stars, body: text.trim() });
      }
    });
    if (done) router.dismissTo({ pathname: '/job/[id]', params: { id } });
  };
  return (
    <FormScreen
      title={words.title}
      detail={words.detail}
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            kind={kind === 'cancel' ? 'danger' : 'primary'}
            label={busy ? 'Sending' : words.button}
            busy={Boolean(busy)}
            onPress={() => void send()}
          />
        </>
      }
    >
      {kind === 'review' ? <StarPicker value={stars} onChange={setStars} /> : null}
      {kind === 'cancel' ? (
        <Choices label="Reason">
          {reasons.map((r) => (
            <Choice
              key={r}
              label={cancelReasons[r]}
              basis={150}
              selected={r === reason}
              onPress={() => {
                setReason(r);
                setProblem(undefined);
              }}
            />
          ))}
        </Choices>
      ) : null}
      {kind === 'finish' && unpaid.length > 0 ? (
        <Text color="danger">
          {unpaid.map((p) => p.title).join(', ')}: {them}’s card hasn’t gone through for this. If
          you finish now, you may not be paid for it. You can ask them to fix their card first.
        </Text>
      ) : null}
      {kind === 'finish' && !again && booking !== null && hours !== null && booking > 0.5 ? (
        <View style={{ gap: space.s }}>
          <Text kind="strong">How many hours did you work?</Text>
          <Stepper
            label="hours worked"
            value={hours}
            text={count(hours, 'hour')}
            min={0.5}
            max={booking}
            step={0.5}
            onChange={setWorked}
          />
          <Text kind="detail" color="muted">
            {them} booked {count(booking, 'hour')}. They only pay for the hours you worked. If it
            took longer, add the extra time to the job first, so they can approve it.
          </Text>
        </View>
      ) : null}
      <TextField
        label={words.label}
        value={text}
        onChange={setText}
        lines={3}
        maxLength={kind === 'review' ? 1000 : 500}
        autoCapitalize="sentences"
      />
    </FormScreen>
  );
}
