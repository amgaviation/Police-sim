import { iconSize, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import { View } from 'react-native';
import { ask } from '@/lib/ask';
import { useService, type FoundWorker } from '@/lib/catalog';
import { useLoad } from '@/lib/load';
import { useSaved } from '@/lib/saved';
import { listed, payWays } from '@/lib/words';
import { Button } from '@/ui/controls';
import { ListRow, Message, Section, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { Page, PageTitle } from './form';
import { WorkerRow } from './home';

export const checks: Record<number, string> = {
  1: 'Only people whose ID we’ve checked can take this job.',
  2: 'Only people who’ve passed an ID and a background check can take this job.',
  3: 'Only people who’ve passed ID and background checks can take this job. Where your state requires a license, we check that too.',
  4: 'Only people who’ve passed ID and background checks can take this job.',
};

export function ServiceScreen({ id }: { id: string }) {
  const theme = useTheme();
  const router = useRouter();
  const { zip } = useSaved();
  const { data: service, problem, again } = useService(id);
  const people = useLoad(
    zip ? `doing:${id}:${zip}` : null,
    async () => (await ask('find_workers', { near_zip: zip, service: id })) as FoundWorker[],
  );
  const post = () => router.push({ pathname: '/post/[service]', params: { service: id } });

  if (problem && !service) {
    return (
      <Page>
        <Message
          announce
          title="We can’t load this job"
          detail={problem}
          action={{ label: 'Try again', onPress: again }}
        />
      </Page>
    );
  }
  if (service === undefined) {
    return (
      <Page>
        <SkeletonRows count={4} label="Loading the job" />
      </Page>
    );
  }
  if (service === null) {
    return (
      <Page>
        <Message
          title="This job isn’t offered"
          detail="Describe what you need in your own words, and we’ll see who can help."
          action={{
            label: 'Describe it',
            onPress: () =>
              router.push({ pathname: '/post/[service]', params: { service: 'other' } }),
          }}
        />
      </Page>
    );
  }
  const ways = listed(service.pricing.map((p) => payWays[p] ?? p));
  return (
    <Page action={<Button label="Post this job" onPress={post} />}>
      <PageTitle title={service.name} detail={`Pay ${ways}.`} />
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <ShieldCheck size={iconSize.control} color={theme.accent} />
        <Text style={{ flex: 1 }}>{checks[service.tier]}</Text>
      </View>
      <Section title="People who do this">
        {!zip ? (
          <ListRow
            title="Set your ZIP code"
            detail="See who’s close by and what they charge"
            label="Set your ZIP code to see who’s close by"
            onPress={() => router.push('/area')}
          />
        ) : people.data ? (
          people.data.length > 0 ? (
            <View>
              {people.data.map((w) => (
                <WorkerRow
                  key={w.worker_id}
                  worker={w}
                  onPress={() =>
                    router.push({
                      pathname: '/worker/[id]',
                      params: { id: w.worker_id, service: id },
                    })
                  }
                />
              ))}
            </View>
          ) : (
            <Text color="muted">
              Nobody near {zip} lists this yet. Post it anyway, and anyone who joins close by will
              see it.
            </Text>
          )
        ) : people.problem ? (
          <Text color="muted">{people.problem}</Text>
        ) : (
          <SkeletonRows count={2} label="Loading people nearby" />
        )}
      </Section>
    </Page>
  );
}
