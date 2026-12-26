import { elevation, iconSize, motion, radius, space } from '@illdoit/shared';
import { useRouter } from 'expo-router';
import LayoutList from 'lucide-react-native/icons/layout-list';
import MapPin from 'lucide-react-native/icons/map-pin';
import PencilLine from 'lucide-react-native/icons/pencil-line';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Keyboard,
  Platform,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
  type DimensionValue,
  type ScrollViewInstance,
} from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ask } from '@/lib/ask';
import type { FoundWorker } from '@/lib/catalog';
import type { Brief } from '@/lib/jobs';
import { useLoad } from '@/lib/load';
import { usePeople } from '@/lib/people';
import { useSaved } from '@/lib/saved';
import { useServiceSearch } from '@/lib/search';
import { useSession } from '@/lib/session';
import { rateWords, usd, within } from '@/lib/words';
import { Choice, Choices, SearchField } from '@/ui/controls';
import { Hand } from '@/ui/drawings/hand';
import { Street } from '@/ui/drawings/street';
import { Avatar, Rating, ratingWords } from '@/ui/person';
import { Banner, column, ListRow, More, Message, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Tap } from '@/ui/tap';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { JobRow } from './job-row';

const spots: { left?: DimensionValue; right?: DimensionValue; top: number }[] = [
  { left: '11%', top: 0.24 },
  { right: '7%', top: 0.16 },
  { left: '39%', top: 0.48 },
  { right: '12%', top: 0.52 },
];

/** Where a pin sits is part of the drawing. It never shows where anyone is. */
function Pin({
  spot,
  label,
  note,
  onPress,
  children,
}: {
  spot: number;
  label: string;
  note: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Tap label={label} onPress={onPress} style={{ alignItems: 'center' }}>
      <View
        style={{
          padding: 3,
          borderRadius: radius.full,
          backgroundColor: theme.raised,
          boxShadow: elevation.floating,
        }}
        key={spot}
      >
        {children}
      </View>
      <View
        style={{
          marginTop: -6,
          borderRadius: radius.s,
          backgroundColor: theme.ink,
          paddingHorizontal: space.s,
          paddingVertical: 1,
        }}
      >
        <Text kind="label" color="bg">
          {note}
        </Text>
      </View>
    </Tap>
  );
}

/** Space the keyboard covers, so the page can scroll clear of it on both platforms. */
function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (e) =>
      setHeight(e.endCoordinates.height),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return height;
}

export function WorkerRow({ worker, onPress }: { worker: FoundWorker; onPress: () => void }) {
  const rate = worker.pricing ? rateWords(worker.pricing, worker.rate_cents) : null;
  const does = worker.does.join(', ');
  return (
    <ListRow
      label={`${worker.name}, ${rate ?? does}, ${ratingWords(worker.stars, worker.reviews)}, ${within(worker.miles)}`}
      leading={<Avatar id={worker.worker_id} name={worker.name} size={48} />}
      title={worker.name}
      detail={rate ?? does}
      onPress={onPress}
      trailing={
        <View style={{ alignItems: 'flex-end' }}>
          <Rating stars={worker.stars} reviews={worker.reviews} />
          <Text kind="detail" color="muted">
            Within {worker.miles} mi
          </Text>
        </View>
      }
    />
  );
}

export function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { session } = useSession();
  const saved = useSaved();
  const [query, setQuery] = useState('');
  const map = Math.round(Math.min(420, Math.max(230, height * 0.4))) + insets.top;
  const keyboard = useKeyboardHeight();
  const page = useRef<ScrollViewInstance>(null);
  const field = useRef(0);
  // While typing, the field sits at the top and results get the space above the keyboard.
  useEffect(() => {
    if (keyboard === 0) return;
    const pulledUp = Platform.OS === 'ios' ? insets.top : 0;
    const top = map - pulledUp - radius.sheet + space.xl + field.current;
    page.current?.scrollTo({ y: top - insets.top - space.s });
  }, [keyboard, map, insets.top]);

  const member = session.state === 'member' ? session.member.id : null;
  const area = useLoad(member && `area:${member}`, () => ask('my_worker_area'));
  const isWorker = (area.data?.length ?? 0) > 0;
  const working = saved.working && isWorker;
  const { zip } = saved;

  const words = query.trim();
  const search = useServiceSearch(working ? '' : query);
  const people = useLoad(
    !working && zip ? `people:${zip}:${member ?? ''}` : null,
    async () => (await ask('find_workers', { near_zip: zip })) as FoundWorker[],
  );
  const named = useLoad(
    !working && zip && words.length >= 2 ? `named:${zip}:${words}` : null,
    async () => (await ask('find_workers', { near_zip: zip, named: words })) as FoundWorker[],
  );
  const yours = usePeople(working ? null : member);
  // Someone whose profile or checks aren't finished sees no jobs, and needs to know why.
  const ready = useLoad(working ? `ready:${member ?? ''}` : null, async () =>
    (await ask('my_live_services')).some((s) => s.live),
  );
  const jobs = useLoad(
    working ? `nearby:${member ?? ''}` : null,
    async () => (await ask('nearby_jobs', {})) as Brief[],
    20_000,
  );
  const openWorker = (id: string) => router.push({ pathname: '/worker/[id]', params: { id } });
  const openJob = (id: string) => router.push({ pathname: '/job/[id]', params: { id } });
  const shownPeople = words.length >= 2 ? (named.data ?? []) : (people.data ?? []);
  const active = working ? jobs : people;
  const [pulling, setPulling] = useState(false);
  const pull = () => {
    setPulling(true);
    active.again();
    // The list itself shows whether it worked. The control only confirms the pull.
    setTimeout(() => setPulling(false), 700);
  };

  return (
    <ScrollView
      ref={page}
      contentContainerStyle={{ paddingBottom: keyboard }}
      style={{ flex: 1, backgroundColor: theme.raised }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={pulling} onRefresh={pull} tintColor={theme.muted} />
      }
    >
      {/* iOS insets the content below the status bar. Pull the drawing back up behind it. */}
      <View style={{ height: map, marginTop: Platform.OS === 'ios' ? -insets.top : 0 }}>
        <Street height={map} />
        {(working ? (jobs.data ?? []) : (people.data ?? [])).slice(0, spots.length).map((it, i) => {
          const spot = spots[i];
          return (
            <Animated.View
              key={'worker_id' in it ? it.worker_id : it.id}
              entering={FadeInDown.delay(i * motion.stagger).reduceMotion(ReduceMotion.System)}
              style={{
                position: 'absolute',
                left: spot?.left,
                right: spot?.right,
                top: insets.top + (map - insets.top) * (spot?.top ?? 0),
              }}
            >
              {'worker_id' in it ? (
                <Pin
                  spot={i}
                  label={`${it.name}, ${within(it.miles)}`}
                  note={it.name.split(' ')[0] ?? ''}
                  onPress={() => openWorker(it.worker_id)}
                >
                  <Avatar id={it.worker_id} name={it.name} size={map > 300 ? 56 : 48} />
                </Pin>
              ) : (
                <Pin
                  spot={i}
                  label={`${it.title}, ${it.price_cents === null ? 'open to offers' : usd(it.price_cents)}`}
                  note={it.price_cents === null ? 'Offers' : usd(it.price_cents)}
                  onPress={() => openJob(it.id)}
                >
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: radius.full,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.map.yard,
                    }}
                  >
                    <Hand size={iconSize.control} color={theme.accent} />
                  </View>
                </Pin>
              )}
            </Animated.View>
          );
        })}
        <View style={{ position: 'absolute', top: insets.top + space.s, left: space.l }}>
          <Tap
            label={
              working
                ? 'Your work area. Change it'
                : zip
                  ? `Looking near ${zip}. Change it`
                  : 'Set your ZIP code'
            }
            onPress={() => router.push(working ? '/work/area' : '/area')}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.s,
              borderRadius: radius.full,
              boxShadow: elevation.floating,
              backgroundColor: theme.raised,
              paddingHorizontal: space.l,
            }}
          >
            <MapPin size={iconSize.inline} color={theme.accent} />
            <Text kind="strong">
              {working ? 'Your area' : zip ? `Near ${zip}` : 'Set your ZIP code'}
            </Text>
          </Tap>
        </View>
      </View>
      <View
        style={{
          marginTop: -radius.sheet,
          borderTopLeftRadius: radius.sheet,
          borderTopRightRadius: radius.sheet,
          backgroundColor: theme.raised,
          padding: space.xl,
        }}
      >
        <View style={[column, { gap: space.m }]}>
          {isWorker ? (
            <Choices label="What you’re here for">
              <Choice
                label="Get help"
                selected={!working}
                onPress={() => saved.setWorking(false)}
              />
              <Choice label="Find work" selected={working} onPress={() => saved.setWorking(true)} />
            </Choices>
          ) : null}
          <Text heading kind="hero">
            {working ? 'Jobs near you' : 'What needs doing?'}
          </Text>
          {working ? (
            <NearbyJobs jobs={jobs} ready={ready.data !== false} onOpen={openJob} />
          ) : (
            <>
              <View onLayout={(e) => (field.current = e.nativeEvent.layout.y)}>
                <SearchField
                  label="Search for a job or a person"
                  hint="My sink is leaking"
                  value={query}
                  onChange={setQuery}
                />
              </View>
              {!words && saved.draft ? (
                <Banner
                  icon={PencilLine}
                  title={`Finish posting: ${saved.draft.title}`}
                  detail="Saved on this phone, ready when you are"
                  onPress={() =>
                    router.push({
                      pathname: '/post/[service]',
                      params: {
                        service: saved.draft?.service ?? 'other',
                        ...(saved.draft?.worker ? { worker: saved.draft.worker } : {}),
                        ...(saved.draft?.book ? { book: '1' } : {}),
                        ...(saved.draft?.phrase ? { title: saved.draft.phrase } : {}),
                        ...(saved.draft?.from ? { from: saved.draft.from } : {}),
                      },
                    })
                  }
                />
              ) : null}
              {!words ? (
                <ListRow
                  leading={
                    <View
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: radius.m,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: theme.fill,
                      }}
                    >
                      <LayoutList size={iconSize.control} color={theme.ink} />
                    </View>
                  }
                  title="Browse every kind of job"
                  detail="From taking the bins out to fixing a car"
                  label="Browse every kind of job"
                  trailing={<More />}
                  onPress={() => router.push('/browse')}
                />
              ) : null}
              {!words && (yours.data ?? []).length > 0 ? (
                <>
                  <Text heading kind="heading">
                    Your people
                  </Text>
                  <View>
                    {(yours.data ?? []).slice(0, 5).map((p) => {
                      const did = p.last_title ? `Last time: ${p.last_title}` : 'Saved by you';
                      return (
                        <ListRow
                          key={p.worker_id}
                          leading={<Avatar id={p.worker_id} name={p.name} size={48} />}
                          title={p.name}
                          detail={did}
                          label={`${p.name}. ${did}. ${ratingWords(p.stars, p.reviews)}`}
                          trailing={<Rating stars={p.stars} reviews={p.reviews} />}
                          onPress={() =>
                            router.push({
                              pathname: '/worker/[id]',
                              params: {
                                id: p.worker_id,
                                ...(p.last_service ? { service: p.last_service } : {}),
                              },
                            })
                          }
                        />
                      );
                    })}
                  </View>
                </>
              ) : null}
              {search.notYet ? (
                <Text announce={`${search.notYet} isn’t offered yet`}>
                  <Text kind="strong">{search.notYet}</Text> isn’t offered yet. We’ll open it once
                  the extra checks it needs are in place.
                </Text>
              ) : null}
              {search.waiting && search.services.length === 0 ? (
                <SkeletonRows count={3} label="Searching" />
              ) : null}
              {search.failed ? (
                <Message
                  announce
                  title="Search isn’t loading"
                  detail="Check your signal, then try again."
                  action={{ label: 'Try again', onPress: search.retry }}
                />
              ) : null}
              {search.services.length > 0 ? (
                <View>
                  {search.services.map((s) => (
                    <ListRow
                      key={s.id}
                      title={s.name}
                      detail={s.category}
                      label={`${s.name}, ${s.category}`}
                      onPress={() =>
                        router.push({ pathname: '/service/[id]', params: { id: s.id } })
                      }
                    />
                  ))}
                </View>
              ) : null}
              {words && !search.waiting && !search.failed ? (
                <ListRow
                  title={search.services.length > 0 ? 'None of these fit?' : 'Nothing by that name'}
                  detail="Describe it in your own words and post it"
                  label="Describe the job in your own words"
                  trailing={<More />}
                  onPress={() =>
                    router.push({
                      pathname: '/post/[service]',
                      params: { service: 'other', title: words },
                    })
                  }
                />
              ) : null}
              {shownPeople.length > 0 ? (
                <>
                  <Text heading kind="heading">
                    {words ? 'People by that name' : 'People nearby'}
                  </Text>
                  <View>
                    {shownPeople.map((w) => (
                      <WorkerRow
                        key={w.worker_id}
                        worker={w}
                        onPress={() => openWorker(w.worker_id)}
                      />
                    ))}
                  </View>
                </>
              ) : null}
              {!words ? <PeopleState zip={zip} ready={saved.ready} people={people} /> : null}
            </>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

/** What to say when there is nobody to list: no ZIP yet, still loading, a failure, or nobody close. */
function PeopleState({
  zip,
  ready,
  people,
}: {
  zip: string | null;
  ready: boolean;
  people: { data: FoundWorker[] | undefined; problem: string | undefined; again: () => void };
}) {
  const router = useRouter();
  if (!ready) return null;
  if (!zip) {
    return (
      <Message
        title="See who’s nearby"
        detail="Your ZIP code is all we need. No account, no exact location."
        action={{ label: 'Set your ZIP code', onPress: () => router.push('/area') }}
      />
    );
  }
  if (people.problem && !people.data) {
    return (
      <Message
        title="We can’t load people nearby"
        detail={people.problem}
        action={{ label: 'Try again', onPress: people.again }}
      />
    );
  }
  if (!people.data) return <SkeletonRows count={3} label="Loading people nearby" />;
  if (people.problem) return <StaleNote />;
  if (people.data.length > 0) return null;
  return (
    <Message
      title={`Nobody near ${zip} yet`}
      detail="Post the job anyway. People who sign up close by will see it."
      action={{ label: 'Pick a job to post', onPress: () => router.push('/browse') }}
    />
  );
}

function NearbyJobs({
  jobs,
  ready,
  onOpen,
}: {
  /** False when none of their services can take jobs yet. */
  ready: boolean;
  jobs: { data: Brief[] | undefined; problem: string | undefined; again: () => void };
  onOpen: (id: string) => void;
}) {
  const router = useRouter();
  if (jobs.problem && !jobs.data) {
    return (
      <Message
        title="We can’t load jobs"
        detail={jobs.problem}
        action={{ label: 'Try again', onPress: jobs.again }}
      />
    );
  }
  if (!jobs.data) return <SkeletonRows count={4} label="Loading jobs near you" />;
  if (jobs.data.length === 0 && !ready) {
    return (
      <Message
        title="You’re not set up to get jobs yet"
        detail="Finish your work page and pass the checks your services need. Jobs show up here after that."
        action={{ label: 'See what’s left', onPress: () => router.push('/work') }}
      />
    );
  }
  if (jobs.data.length === 0) {
    return (
      <Message
        title="Nothing open right now"
        detail="New jobs that match your services land here. More services or a wider area brings more."
        action={{ label: 'Change what you do', onPress: () => router.push('/work') }}
      />
    );
  }
  return (
    <View>
      {jobs.problem ? <StaleNote /> : null}
      {jobs.data.map((job) => (
        <JobRow key={job.id} job={job} onPress={() => onOpen(job.id)} />
      ))}
    </View>
  );
}
