import { space } from '@illdoit/shared';
import { randomUUID } from 'expo-crypto';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { radius } from '@illdoit/shared';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { useGate } from '@/lib/gate';
import { useJob } from '@/lib/jobs';
import { Button, Choice, Choices, TextField } from '@/ui/controls';
import { Message, SkeletonRows } from '@/ui/surfaces';
import { Tap } from '@/ui/tap';
import { Thumb } from '@/ui/pickers';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { FormScreen, Page } from './form';

export const reportAbout = ['person', 'job', 'message', 'photo', 'review'] as const;
export type ReportAbout = (typeof reportAbout)[number];

const kinds: [string, string, ReportAbout[]][] = [
  ['danger', 'Someone’s in danger', ['person', 'job', 'message', 'photo']],
  ['harassment', 'Threats or harassment', ['person', 'job', 'message', 'photo', 'review']],
  ['outside_payment', 'Asked to pay outside the app', ['person', 'job', 'message']],
  ['scam', 'Scam or lying', ['person', 'job', 'message', 'photo', 'review']],
  ['discrimination', 'Discrimination', ['person', 'job', 'message', 'review']],
  ['not_allowed', 'Not allowed here', ['person', 'job', 'photo', 'message']],
  ['not_them', 'Not the person shown', ['person']],
  ['under_18', 'Under 18', ['person']],
  ['other', 'Something else', ['person', 'job', 'message', 'photo', 'review']],
];
const titles: Record<ReportAbout, string> = {
  person: 'What’s wrong?',
  job: 'What’s wrong with this job?',
  message: 'What’s wrong with this message?',
  photo: 'Which one, and what’s wrong?',
  review: 'What’s wrong with this review?',
};

/** Tells our team about a person, a job, a message, a photo, or a review. */
export function ReportScreen({
  about,
  name,
  member,
  job,
  item,
}: {
  about: ReportAbout;
  name: string;
  member?: string | undefined;
  job?: string | undefined;
  item?: string | undefined;
}) {
  const theme = useTheme();
  const router = useRouter();
  const { me } = useGate();
  const { act, busy, problem, setProblem } = useAct();
  // Chosen once, so sending again after a lost answer never doubles it.
  const [id] = useState(randomUUID);
  const [kind, setKind] = useState<string>();
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState(item);
  const [sent, setSent] = useState(false);
  const view = useJob(about === 'photo' && job ? job : '', about === 'photo' ? me : null);
  const photos = (view.data?.photos ?? []).filter((p) => !p.mine);

  if (sent) {
    return (
      <FormScreen
        title="Thanks for telling us"
        detail={`A person on our team reads every report. We don’t tell ${name} who sent it.`}
        action={<Button label="Done" onPress={() => router.back()} />}
      >
        {kind === 'danger' ? (
          <>
            <Text>We don’t watch reports every minute. If someone is in danger now, call 911.</Text>
            <Button
              kind="danger"
              label="Call 911"
              onPress={() => void Linking.openURL('tel:911')}
            />
          </>
        ) : about === 'review' ? null : (
          <Text color="muted">You can block them too, from their page, the job, or the chat.</Text>
        )}
      </FormScreen>
    );
  }
  if (about === 'photo' && !view.data) {
    return (
      <Page>
        {view.problem ? (
          <Message
            title="We can’t load the photos"
            detail={view.problem}
            action={{ label: 'Try again', onPress: view.again }}
          />
        ) : (
          <SkeletonRows count={3} label="Loading the photos" />
        )}
      </Page>
    );
  }
  const send = async () => {
    if (about === 'photo' && !photo) {
      setProblem('Tap the one you mean first.');
      return;
    }
    if (!kind) {
      setProblem('Pick what’s wrong.');
      return;
    }
    if (kind === 'other' && note.trim().length < 5) {
      setProblem('Tell us what happened.');
      return;
    }
    const done = await act('send', () =>
      ask('report', {
        new_id: id,
        about,
        kind,
        note: note.trim(),
        member: member ?? null,
        job: job ?? null,
        item: about === 'photo' ? (photo ?? null) : (item ?? null),
      }),
    );
    if (done) setSent(true);
  };
  return (
    <FormScreen
      title={titles[about]}
      detail={`We don’t tell ${name} who sent this.`}
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : null}
          <Button
            label={busy ? 'Sending' : 'Send report'}
            busy={Boolean(busy)}
            onPress={() => void send()}
          />
        </>
      }
    >
      {about === 'photo' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {photos.map((p, i) => (
            <Tap
              key={p.id}
              role="radio"
              label={`${p.video ? 'Video' : 'Photo'} ${i + 1} of ${photos.length}`}
              state={{ checked: p.id === photo }}
              onPress={() => setPhoto(p.id)}
              style={{
                borderRadius: radius.m,
                borderWidth: 4,
                borderColor: p.id === photo ? theme.accent : theme.bg,
              }}
            >
              <Thumb photo={p} size={96} />
            </Tap>
          ))}
        </View>
      ) : null}
      <Choices label="What’s wrong">
        {kinds
          .filter(([, , fits]) => fits.includes(about))
          .map(([key, label]) => (
            <Choice
              key={key}
              label={label}
              basis={150}
              selected={key === kind}
              onPress={() => {
                setKind(key);
                setProblem(undefined);
              }}
            />
          ))}
      </Choices>
      <TextField
        label="What happened? (optional)"
        value={note}
        onChange={setNote}
        lines={3}
        maxLength={1000}
        autoCapitalize="sentences"
      />
    </FormScreen>
  );
}
