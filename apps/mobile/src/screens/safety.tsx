import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import Flag from 'lucide-react-native/icons/flag';
import PhoneCall from 'lucide-react-native/icons/phone-call';
import Share2 from 'lucide-react-native/icons/share-2';
import { Share, View } from 'react-native';
import { ask, rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend, site } from '@/lib/backend';
import { useGate } from '@/lib/gate';
import { people } from '@/lib/jobs';
import { useLoad } from '@/lib/load';
import { Button } from '@/ui/controls';
import { Message, Section, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { Page, PageTitle } from './form';

/** Help during a job: 911, someone who knows where you are, and our team. */
export function SafetyScreen({ job: id }: { job: string }) {
  const router = useRouter();
  const { me } = useGate();
  const { act, busy, problem } = useAct();
  const {
    data,
    problem: failed,
    again,
  } = useLoad(me && `safety:${id}:${me}`, async () => {
    const [found] = await rows(
      backend.from('jobs').select('customer_id, worker_id, title, city, zip').eq('id', id),
    );
    if (!found?.worker_id) return null;
    const customer = found.customer_id === me;
    const [address, shared, who] = await Promise.all([
      customer
        ? rows(backend.from('job_addresses').select('line1, line2').eq('job_id', id))
        : // Not shown yet, or not anymore. The call still works.
          ask('job_address', { job: id }).catch(() => []),
      ask('sharing', { job: id }),
      people([customer ? found.worker_id : found.customer_id]),
    ]);
    const street = address[0] as { line1: string | null; line2: string | null } | undefined;
    return {
      them: Object.values(who)[0],
      address: street?.line1
        ? [street.line1, street.line2, found.city, found.zip].filter(Boolean).join(', ')
        : null,
      shared,
    };
  });
  const call = () => void Linking.openURL('tel:911');
  const emergency = (
    <>
      <Button kind="danger" icon={PhoneCall} label="Call 911" onPress={call} />
      <Text kind="detail" color="muted">
        This opens your phone’s call screen. We don’t watch jobs live, and we can’t send help.
      </Text>
    </>
  );
  if (!data) {
    return (
      <Page>
        <PageTitle title="Need help now?" />
        {/* Nothing to load stands between someone and this button. */}
        {emergency}
        {data === null || failed ? (
          <Message
            title={data === null ? 'Nobody is booked for this job' : 'We can’t load this job'}
            detail={failed ?? 'Sharing and reports open once someone is.'}
            action={{ label: 'Try again', onPress: again }}
          />
        ) : (
          <SkeletonRows count={2} label="Loading the job" />
        )}
      </Page>
    );
  }
  const name = data.them?.name ?? 'them';
  const share = () =>
    act('share', async () => {
      const link = await ask('share_job', { job: id });
      await Share.share({
        message: `I’m on a job with ${name}. You can follow it here until it’s done: ${site(`trip/${link}`)}`,
      });
    }).then(again);
  return (
    <Page>
      <PageTitle title="Need help now?" />
      {emergency}
      {data.address ? (
        <View accessible>
          <Text kind="detail" color="muted">
            Where this job is
          </Text>
          <Text kind="title" selectable>
            {data.address}
          </Text>
        </View>
      ) : null}
      {problem ? (
        <Text kind="detail" color="danger" announce={problem}>
          {problem}
        </Text>
      ) : null}
      <Section
        title="Let someone know"
        detail="They get a link with your first names, the town, and how the job is going. No address or phone number."
      >
        <Button
          small
          kind="secondary"
          icon={Share2}
          label={data.shared ? 'Share a new link' : 'Share this job'}
          busy={busy === 'share'}
          onPress={() => void share()}
        />
        {data.shared ? (
          <>
            <Text kind="detail" color="muted">
              It’s being shared now. The link stops working soon after the job ends.
            </Text>
            <Button
              small
              kind="secondary"
              label="Stop sharing"
              busy={busy === 'stop'}
              onPress={() => void act('stop', () => ask('stop_sharing', { job: id })).then(again)}
            />
          </>
        ) : null}
      </Section>
      <Section title="Something wrong?" detail="A person on our team reads every report.">
        <Button
          small
          kind="secondary"
          icon={Flag}
          label={`Report ${name}`}
          onPress={() =>
            router.push({
              pathname: '/report',
              params: { about: 'person', name, member: data.them?.user_id ?? '', job: id },
            })
          }
        />
      </Section>
    </Page>
  );
}
