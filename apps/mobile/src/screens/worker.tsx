import { iconSize, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Ban from 'lucide-react-native/icons/ban';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import { View } from 'react-native';
import { ask, rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { useSaved } from '@/lib/saved';
import { monthDay } from '@/lib/time';
import { count, rateWords } from '@/lib/words';
import { Button } from '@/ui/controls';
import { Avatar, Rating, ratingWords } from '@/ui/person';
import { ListRow, Message, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { Page } from './form';
import { loadRates } from './post';

/** Someone's public page: who they are, what they do and charge, and what people said. */
export function WorkerScreen({ id, service }: { id: string; service?: string | undefined }) {
  const theme = useTheme();
  const router = useRouter();
  const gate = useGate();
  const { zip } = useSaved();
  const { act, busy, problem: refused } = useAct();
  const { data, problem, again } = useLoad(
    `worker:${id}:${zip ?? ''}:${gate.me ?? ''}`,
    async () => {
      const [[page], rates, reviews] = await Promise.all([
        ask('worker_page', { worker: id, near_zip: zip }),
        loadRates(id),
        rows(
          backend
            .from('reviews')
            .select('stars, body, written_at')
            .eq('subject_id', id)
            .eq('of_worker', true)
            .not('shown_at', 'is', null)
            .order('written_at', { ascending: false })
            .limit(20),
        ),
      ]);
      return page ? { page, rates, reviews } : null;
    },
  );

  if (data === undefined) {
    return (
      <Page>
        {problem ? (
          <Message
            announce
            title="We can’t load this page"
            detail={problem}
            action={{ label: 'Try again', onPress: again }}
          />
        ) : (
          <SkeletonRows count={5} label="Loading their page" />
        )}
      </Page>
    );
  }
  if (data === null) {
    return (
      <Page>
        <Message
          title="This person isn’t taking jobs"
          detail="Someone else nearby can help."
          action={{ label: 'Back to the block', onPress: () => router.dismissTo('/') }}
        />
      </Page>
    );
  }
  const { page, rates, reviews } = data;
  const stars = page.stars as number | null;
  const miles = page.miles as number | null;
  const self = gate.me === id;
  // The service they came for goes first and gets the main button.
  const sorted = [...rates].sort(
    (a, b) => Number(b.service_id === service) - Number(a.service_id === service),
  );
  const main = sorted[0];
  const open = (rate: (typeof rates)[number]) => {
    const book = page.accepting && rate.instant_book;
    router.push({
      pathname: '/post/[service]',
      params: { service: rate.service_id, worker: id, ...(book ? { book: '1' } : {}) },
    });
  };
  const block = async () => {
    if (!gate.pass()) return;
    const done = await act('block', () =>
      rows(backend.from('blocks').insert({ blocked_id: id }).select('blocked_id')),
    );
    if (done) router.dismissTo('/');
  };
  const canBook = page.accepting && main?.instant_book === true;
  return (
    <Page
      action={
        main && !self ? (
          <Button
            label={canBook ? `Book ${page.name}` : `Ask ${page.name}`}
            onPress={() => open(main)}
          />
        ) : undefined
      }
    >
      {problem ? <StaleNote /> : null}
      <View style={{ alignItems: 'center', gap: space.s }}>
        <Avatar id={id} name={page.name} size={112} />
        <Text heading kind="hero" style={{ textAlign: 'center' }}>
          {page.name}
        </Text>
        <View
          accessible
          accessibilityLabel={`${ratingWords(stars, page.reviews)}, ${count(page.jobs_done, 'job')} done${miles === null ? '' : `, about ${count(miles, 'mile')} away`}`}
          style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.m }}
        >
          <Rating stars={stars} reviews={page.reviews} />
          <Text kind="detail" color="muted">
            {count(page.jobs_done, 'job')} done
          </Text>
          {miles === null ? null : (
            <Text kind="detail" color="muted">
              About {count(miles, 'mile')} away
            </Text>
          )}
        </View>
      </View>
      {page.about ? <Text>{page.about}</Text> : null}
      <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
        <ShieldCheck size={iconSize.control} color={theme.accent} />
        <Text style={{ flex: 1 }}>
          {page.background_checked ? 'ID and background check passed' : 'ID checked'}
        </Text>
      </View>
      {page.accepting ? null : (
        <Text color="muted">
          {page.name} is taking a break from instant bookings. You can still ask.
        </Text>
      )}
      <Section title="What they do">
        {sorted.length > 0 ? (
          <View>
            {sorted.map((rate) => {
              const words = rateWords(rate.pricing, rate.rate_cents);
              const now = page.accepting && rate.instant_book;
              return (
                <ListRow
                  key={rate.service_id}
                  title={rate.services.name}
                  detail={now ? 'Book now' : 'Ask first'}
                  label={`${rate.services.name}, ${words}. ${now ? 'Book now' : 'Ask first'}`}
                  onPress={self ? undefined : () => open(rate)}
                  trailing={<Text kind="strong">{words}</Text>}
                />
              );
            })}
          </View>
        ) : (
          <Text color="muted">Nothing listed right now.</Text>
        )}
      </Section>
      <Section title="What people say">
        {reviews.length > 0 ? (
          reviews.map((r) => (
            <View key={r.written_at} style={{ gap: space.xs, paddingVertical: space.s }}>
              <View style={{ flexDirection: 'row', gap: space.s }}>
                <Text kind="detailStrong">{count(r.stars, 'star')}</Text>
                <Text kind="detail" color="muted">
                  {monthDay(r.written_at)}
                </Text>
              </View>
              {r.body ? <Text>{r.body}</Text> : null}
            </View>
          ))
        ) : (
          <Text color="muted">No reviews yet. Everyone starts somewhere.</Text>
        )}
      </Section>
      {self ? null : (
        <>
          {refused ? (
            <Text kind="detail" color="danger" announce={refused}>
              {refused}
            </Text>
          ) : null}
          <Button
            small
            kind="secondary"
            icon={Ban}
            label={`Block ${page.name}`}
            busy={busy === 'block'}
            onPress={() => void block()}
          />
          <Text kind="detail" color="muted">
            You won’t see each other or get each other’s jobs. They aren’t told. You can undo it
            under You.
          </Text>
        </>
      )}
    </Page>
  );
}
