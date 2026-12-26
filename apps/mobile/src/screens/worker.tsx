import { iconSize, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import Flag from 'lucide-react-native/icons/flag';
import Heart from 'lucide-react-native/icons/heart';
import HeartOff from 'lucide-react-native/icons/heart-off';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import { useState } from 'react';
import { View } from 'react-native';
import { useAct } from '@/lib/act';
import { ask, rows } from '@/lib/ask';
import { backend } from '@/lib/backend';
import { changed } from '@/lib/changes';
import { useGate } from '@/lib/gate';
import { useLoad } from '@/lib/load';
import { usePeople } from '@/lib/people';
import { useSaved } from '@/lib/saved';
import { monthDay } from '@/lib/time';
import { count, rateWords, within } from '@/lib/words';
import { Button, IconButton } from '@/ui/controls';
import { Avatar, Rating, ratingWords } from '@/ui/person';
import { ListRow, Message, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { BlockPerson } from './block';
import { Page } from './form';
import { loadRates } from './post';

/** Someone's public page: who they are, what they do and charge, and what people said. */
export function WorkerScreen({ id, service }: { id: string; service?: string | undefined }) {
  const theme = useTheme();
  const router = useRouter();
  const gate = useGate();
  const { zip } = useSaved();
  const people = usePeople(gate.me);
  const { act, problem: refused } = useAct();
  // Shown at once. The server hears about it right after.
  const [kept, setKept] = useState<boolean>();
  const { data, problem, again } = useLoad(
    `worker:${id}:${zip ?? ''}:${gate.me ?? ''}`,
    async () => {
      const [[page], rates, reviews] = await Promise.all([
        ask('worker_page', { worker: id, near_zip: zip }),
        loadRates(id),
        rows(
          backend
            .from('reviews')
            .select('id, stars, body, shown_at')
            .eq('subject_id', id)
            .eq('of_worker', true)
            .not('shown_at', 'is', null)
            .order('shown_at', { ascending: false })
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
  const saved = kept ?? people.data?.some((p) => p.worker_id === id && p.saved) ?? false;
  const keep = () => {
    if (!gate.me) {
      gate.pass();
      return;
    }
    setKept(!saved);
    void act('keep', () =>
      saved
        ? rows(backend.from('favorites').delete().eq('worker_id', id).select('worker_id'))
        : rows(
            backend
              .from('favorites')
              .upsert({ worker_id: id }, { ignoreDuplicates: true })
              .select('worker_id'),
          ),
    ).then((ok) => {
      if (ok) changed.tell();
      else setKept(saved);
    });
  };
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
  const canBook = page.accepting && main?.instant_book === true;
  return (
    <Page
      action={
        main && !self && page.id_checked ? (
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
          accessibilityLabel={`${ratingWords(stars, page.reviews)}, ${count(page.jobs_done, 'job')} done${miles === null ? '' : `, ${within(miles)}`}`}
          style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.m }}
        >
          <Rating stars={stars} reviews={page.reviews} />
          <Text kind="detail" color="muted">
            {count(page.jobs_done, 'job')} done
          </Text>
          {miles === null ? null : (
            <Text kind="detail" color="muted">
              Within {count(miles, 'mile')}
            </Text>
          )}
        </View>
      </View>
      {self ? null : (
        <Button
          small
          kind="secondary"
          icon={saved ? HeartOff : Heart}
          label={saved ? 'Saved. Take off your list' : 'Save for next time'}
          say={saved ? `Take ${page.name} off your list` : `Save ${page.name} for next time`}
          onPress={keep}
        />
      )}
      {refused ? (
        <Text color="danger" announce={refused}>
          {refused}
        </Text>
      ) : null}
      {page.about ? <Text>{page.about}</Text> : null}
      {page.id_checked ? (
        <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
          <ShieldCheck size={iconSize.control} color={theme.accent} />
          <Text style={{ flex: 1 }}>
            {page.background_checked ? 'ID and background check passed' : 'ID checked'}
          </Text>
        </View>
      ) : (
        <Text color="muted">{page.name} isn’t taking jobs right now.</Text>
      )}
      {page.accepting || !page.id_checked ? null : (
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
                  detail={page.id_checked ? (now ? 'Book now' : 'Ask first') : undefined}
                  label={`${rate.services.name}, ${words}${page.id_checked ? `. ${now ? 'Book now' : 'Ask first'}` : ''}`}
                  onPress={self || !page.id_checked ? undefined : () => open(rate)}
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
            <View key={r.id} style={{ gap: space.xs, paddingVertical: space.s }}>
              <View style={{ flexDirection: 'row', gap: space.s, alignItems: 'center' }}>
                <Text kind="detailStrong">{count(r.stars, 'star')}</Text>
                <Text kind="detail" color="muted" style={{ flex: 1 }}>
                  {monthDay(r.shown_at ?? '')}
                </Text>
                {r.body && gate.joined ? (
                  <IconButton
                    icon={Flag}
                    label={`Report this review from ${monthDay(r.shown_at ?? '')}`}
                    onPress={() =>
                      router.push({
                        pathname: '/report',
                        params: { about: 'review', name: 'the person who wrote it', item: r.id },
                      })
                    }
                  />
                ) : null}
              </View>
              {r.body ? <Text>{r.body}</Text> : null}
            </View>
          ))
        ) : (
          <Text color="muted">No reviews yet. Everyone starts somewhere.</Text>
        )}
      </Section>
      {self ? null : gate.joined ? (
        <>
          <Button
            small
            kind="secondary"
            icon={Flag}
            label={`Report ${page.name}`}
            onPress={() =>
              router.push({
                pathname: '/report',
                params: { about: 'person', name: page.name, member: id },
              })
            }
          />
          <BlockPerson id={id} name={page.name} onDone={() => router.dismissTo('/')} />
        </>
      ) : null}
    </Page>
  );
}
