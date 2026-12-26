import { iconSize, radius, space, type JobState } from '@illdoit/shared';
import * as Linking from 'expo-linking';
import { Stack, useRouter } from 'expo-router';
import Flag from 'lucide-react-native/icons/flag';
import MapPin from 'lucide-react-native/icons/map-pin';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Repeat from 'lucide-react-native/icons/repeat';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { useSettings, type FoundWorker } from '@/lib/catalog';
import { useGate } from '@/lib/gate';
import { useJob, type Brief, type Job, type JobView, type Offer } from '@/lib/jobs';
import { useLoad } from '@/lib/load';
import { useNow } from '@/lib/now';
import { dropPhoto } from '@/lib/photo-files';
import { sendPhoto } from '@/lib/photos';
import { usePlans } from '@/lib/plans';
import { refusedFor } from '@/lib/problems';
import { useDraft } from '@/lib/saved';
import { clock, dayOf, dayWords, elsewhere, lengthWords, moment, windowWords } from '@/lib/time';
import {
  answered,
  count,
  eventWords,
  listed,
  priceWords,
  stateWords,
  usd,
  within,
} from '@/lib/words';
import { Button, Choice, Choices } from '@/ui/controls';
import { Avatar, Rating, ratingWords } from '@/ui/person';
import { AddPhotos, localPhotos, Photos } from '@/ui/pickers';
import { ListRow, Message, More, Section, SkeletonRows, StaleNote } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useTheme } from '@/ui/theme';
import { Arrival, ShareArrival, useStopSharing } from './arrival';
import { BlockPerson } from './block';
import { Page } from './form';
import { OfferNotices } from './notices';
import { Adding, ExtraAsked, JobEarnings, JobPrice, PaymentProblem, Stages } from './job-money';

/** What to say about a job that was just sent. */
interface Sent {
  /** Photos that did not upload. */
  lost: number;
  /** It had already arrived, before their last change. */
  early: boolean;
  /** Someone they asked for who can't take it. */
  without: string | undefined;
}
type Kind = 'cancel' | 'fix' | 'dispute' | 'finish' | 'review';

/** One job, for whoever is looking: the customer, the person doing it, or someone deciding whether to offer. */
export function JobScreen({
  id,
  ...sent
}: {
  id: string;
} & Sent) {
  const router = useRouter();
  const gate = useGate();
  const view = useJob(id, gate.me);
  if (!gate.me) {
    return (
      <Page>
        <Message
          title="Sign in to see this job"
          detail="Jobs are only shown to the people involved."
          action={{ label: 'Sign in or join', onPress: () => gate.pass() }}
        />
      </Page>
    );
  }
  if (!view.data) {
    return (
      <Page>
        {view.problem ? (
          <Message
            announce
            title="We can’t load this job"
            detail={view.problem}
            action={{ label: 'Try again', onPress: view.again }}
          />
        ) : (
          <SkeletonRows count={5} label="Loading the job" />
        )}
      </Page>
    );
  }
  const { job, brief } = view.data;
  if (!job && !brief) {
    return (
      <Page>
        <Message
          title="This job isn’t open anymore"
          detail="Someone else got it, or it was taken down."
          action={{ label: 'Back to the block', onPress: () => router.dismissTo('/') }}
        />
      </Page>
    );
  }
  const shared = {
    view: view.data,
    me: gate.me,
    again: view.again,
    stale: view.problem !== undefined,
  };
  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      {job ? (
        job.customer_id === gate.me ? (
          <CustomerJob {...shared} job={job} {...sent} />
        ) : (
          <WorkerJob {...shared} job={job} />
        )
      ) : brief ? (
        <OpenJob {...shared} brief={brief} />
      ) : null}
    </>
  );
}

interface Shared {
  view: JobView;
  me: string;
  again: () => void;
  stale: boolean;
}

/** The state in words, then the job's name. The state is what people open this page for. */
function Head({
  state,
  title,
  detail,
}: {
  state: string;
  title: string;
  detail?: string | undefined;
}) {
  return (
    <View style={{ gap: space.xs }}>
      <Text kind="strong" color="accent" announce={state}>
        {state}
      </Text>
      <Text heading kind="title">
        {title}
      </Text>
      {detail ? <Text color="muted">{detail}</Text> : null}
    </View>
  );
}

/** What the checking of photos means for each side, and a way to report one. */
function PhotoNotes({ view, name }: { view: JobView; name: string }) {
  const router = useRouter();
  const held = view.photos.filter((p) => p.held && p.mine).length;
  const id = (view.job ?? view.brief)?.id;
  return (
    <>
      {held > 0 ? (
        <Text kind="detail" color="muted">
          A person is checking {count(held, 'thing you added', 'things you added')}. Only you can
          see {held === 1 ? 'it' : 'them'} until then.
        </Text>
      ) : null}
      {id && view.photos.some((p) => !p.mine) ? (
        <Button
          small
          kind="secondary"
          icon={Flag}
          label="Report a photo or video"
          onPress={() =>
            router.push({ pathname: '/report', params: { about: 'photo', name, job: id } })
          }
        />
      ) : null}
    </>
  );
}

/** Opens 911, sharing, and reporting while two people are meeting. */
function Safety({ job, state }: { job: string; state: JobState }) {
  const router = useRouter();
  if (!['booked', 'en_route', 'in_progress'].includes(state)) return null;
  return (
    <ListRow
      leading={<ShieldCheckIcon />}
      title="Safety"
      detail="Share this job with someone, or call 911"
      label="Safety. Share this job with someone, or call 911"
      trailing={<More />}
      onPress={() => router.push({ pathname: '/safety/[job]', params: { job } })}
    />
  );
}
/** The plan this is one visit of. */
function PlanLink({ plan }: { plan: string | null }) {
  const theme = useTheme();
  const router = useRouter();
  const { me } = useGate();
  const { data } = usePlans(plan ? me : null);
  // Someone who only took this one visit has nothing more to see.
  if (!plan || !data || ![...data.hired, ...data.work].some((p) => p.id === plan)) return null;
  return (
    <ListRow
      leading={<Repeat size={iconSize.control} color={theme.accent} />}
      title="One of several visits"
      detail="See all of them, or make changes"
      label="One of several visits. See all of them, or make changes"
      trailing={<More />}
      onPress={() => router.push({ pathname: '/plan/[id]', params: { id: plan } })}
    />
  );
}
function ShieldCheckIcon() {
  const theme = useTheme();
  return <ShieldCheck size={iconSize.control} color={theme.accent} />;
}

function Problem({ text }: { text: string | undefined }) {
  return text ? (
    <Text kind="detail" color="danger" announce={text}>
      {text}
    </Text>
  ) : null;
}

function Facts({
  view,
  job,
  priced = false,
}: {
  /** The price is listed on its own, line by line. */
  priced?: boolean;
  view: JobView;
  job: Pick<Job, 'details' | 'answers' | 'price_cents' | 'hours' | 'time_zone'> & {
    when: string;
    where: string;
  };
}) {
  const facts = [
    {
      ask: 'When',
      said: elsewhere(job.time_zone) ? `${job.when}, on the clock there` : job.when,
    },
    { ask: 'Where', said: job.where },
    ...(priced ? [] : [{ ask: 'Price', said: priceWords(job.price_cents, job.hours) }]),
    ...answered(view.questions, job.answers),
  ];
  const shown = view.photos.filter((p) => p.kind === 'job');
  return (
    <Section title="The job">
      <View style={{ gap: space.m }}>
        {facts.map((fact) => (
          <View key={fact.ask} accessible accessibilityLabel={`${fact.ask}: ${fact.said}`}>
            <Text kind="detail" color="muted">
              {fact.ask}
            </Text>
            <Text>{fact.said}</Text>
          </View>
        ))}
        {job.details ? <Text>{job.details}</Text> : null}
        <Photos photos={shown} job={(view.job ?? view.brief)?.id ?? ''} />
      </View>
    </Section>
  );
}

function PersonRow({
  person,
  detail,
  onPress,
  onMessage,
}: {
  person: { user_id: string; name: string; stars: number | null; reviews: number };
  detail: string;
  onPress?: (() => void) | undefined;
  onMessage?: (() => void) | undefined;
}) {
  return (
    <View style={{ gap: space.s }}>
      <ListRow
        leading={<Avatar id={person.user_id} name={person.name} size={48} />}
        title={person.name}
        detail={detail}
        label={`${person.name}, ${detail}, ${ratingWords(person.stars, person.reviews)}`}
        trailing={<Rating stars={person.stars} reviews={person.reviews} />}
        onPress={onPress}
      />
      {onMessage ? (
        <Button
          small
          kind="secondary"
          icon={MessageCircle}
          label={`Message ${person.name}`}
          onPress={onMessage}
        />
      ) : null}
    </View>
  );
}

function Story({ view }: { view: JobView }) {
  if (view.events.length === 0) return null;
  return (
    <Section title="What’s happened">
      <View style={{ gap: space.m }}>
        {view.events.map((e) => {
          const { what, why } = eventWords(e);
          return (
            <View key={e.id}>
              <Text kind="strong">{what}</Text>
              <Text kind="detail" color="muted">
                {moment(e.at)}
                {why ? `. ${why}` : ''}
              </Text>
              {e.note ? <Text>{e.note}</Text> : null}
            </View>
          );
        })}
      </View>
    </Section>
  );
}

function Proof({ view }: { view: JobView }) {
  const of = (kind: 'before' | 'after') => view.photos.filter((p) => p.kind === kind);
  const [before, after] = [of('before'), of('after')];
  return (
    <>
      {before.length > 0 ? (
        <Section title="Before">
          <Photos photos={before} job={view.job?.id ?? ''} />
        </Section>
      ) : null}
      {after.length > 0 ? (
        <Section title="After">
          <Photos photos={after} job={view.job?.id ?? ''} />
        </Section>
      ) : null}
    </>
  );
}

function Reviews({ view, onReview }: { view: JobView; onReview: () => void }) {
  const router = useRouter();
  const { data: settings } = useSettings();
  const { myReview, theirReview } = view;
  return (
    <Section title="Reviews">
      {theirReview ? (
        <Text>
          They gave you {count(theirReview.stars, 'star')}
          {theirReview.body ? `: ${theirReview.body}` : '.'}
        </Text>
      ) : null}
      {theirReview?.body && view.job ? (
        <Button
          small
          kind="secondary"
          icon={Flag}
          label="Report this review"
          onPress={() =>
            router.push({
              pathname: '/report',
              params: { about: 'review', name: 'them', job: view.job?.id ?? '' },
            })
          }
        />
      ) : null}
      {myReview ? (
        <Text color="muted">
          You gave {count(myReview.stars, 'star')}.
          {theirReview
            ? ''
            : ` Both reviews show once they’ve written theirs, or after ${settings?.review_reveal_days ?? 14} days.`}
        </Text>
      ) : (
        <Button small kind="secondary" label="Write a review" onPress={onReview} />
      )}
    </Section>
  );
}

function useNote(job: string) {
  const router = useRouter();
  return (kind: Kind) => router.push({ pathname: '/note/[job]', params: { job, kind } });
}

const live: JobState[] = ['booked', 'en_route', 'in_progress', 'submitted', 'disputed'];

const checking = (view: JobView) =>
  view.events.findLast((e) => e.action.startsWith('dispute'))?.actor === 'system'
    ? 'Nobody marked this done, so a person on our team is checking how it went.'
    : 'A person on our team will read this and get back to you.';

function CustomerJob({
  view,
  job,
  again,
  stale,
  lost,
  early,
  without,
}: Shared & { job: Job } & Sent) {
  const router = useRouter();
  const note = useNote(job.id);
  const { act, busy, problem } = useAct();
  const settings = useSettings().data;
  const now = useNow(60_000);
  const worker = job.worker_id ? view.people[job.worker_id] : undefined;
  const chat = (id: string) =>
    router.push({ pathname: '/chat/[job]/[worker]', params: { job: job.id, worker: id } });
  const offers = view.offers.filter((o) => o.state === 'sent');
  const { state } = job;
  const releases =
    state === 'submitted' && job.submitted_at && settings
      ? new Date(new Date(job.submitted_at).getTime() + settings.auto_release_hours * 3_600_000)
      : null;
  const disputable =
    state === 'completed' &&
    // Our team's decision ends it.
    !view.events.some((e) => e.action === 'resolve_complete') &&
    job.completed_at &&
    settings &&
    new Date(job.completed_at).getTime() + settings.dispute_window_hours * 3_600_000 > now;

  const tippable =
    settings &&
    job.completed_at &&
    Date.parse(job.completed_at) + settings.tip_days * 86_400_000 > now &&
    view.money.filter((p) => p.kind === 'tip' && p.pays !== 'cancelled').length === 0;

  const over = state === 'cancelled' || state === 'expired';
  const last = view.events.at(-1);
  const dropped = over && last?.actor === 'worker' && last.reason !== 'no_show';
  let detail: string | undefined;
  if (state === 'held') detail = heldWords[job.held_for ?? 'tier'];
  else if (state === 'open')
    detail =
      offers.length > 0
        ? 'Pick the one you like. Nobody is booked until you do.'
        : job.first_come
          ? 'The first person who says yes gets it.'
          : last?.action.startsWith('reopen')
            ? 'The person you booked dropped out, so other people can see it again.'
            : 'People nearby can see it now. You’ll find their offers here.';
  else if (state === 'booked' && job.starts_at) detail = moment(job.starts_at, job.time_zone);
  else if (state === 'disputed') detail = checking(view);
  else if (dropped)
    detail = `${worker?.name ?? 'The person you booked'} can’t do it. Post it again to find someone else.`;
  else if (state === 'expired') detail = 'Its time passed before anyone was booked.';
  else if (releases)
    detail = `Look it over. If we don’t hear from you, it’s approved ${moment(releases)}.`;

  return (
    <Page
      action={
        state === 'submitted' ? (
          <>
            <Problem text={problem} />
            <Button
              label="Looks good, approve it"
              busy={busy === 'approve'}
              onPress={() =>
                void act('approve', () => ask('approve_job', { job: job.id })).then(again)
              }
            />
            <Button kind="secondary" label="Ask for a fix" onPress={() => note('fix')} />
          </>
        ) : undefined
      }
    >
      {stale ? <StaleNote /> : null}
      <Head
        state={
          state === 'open' && offers.length > 0
            ? count(offers.length, 'offer')
            : stateWords(state, 'customer')
        }
        title={job.title}
        detail={detail}
      />
      {lost > 0 ? (
        <Text color="danger">
          {count(lost, 'photo')} didn’t upload. The job is posted. Add them again below.
        </Text>
      ) : null}
      {early ? (
        <Text>
          This went in the first time you sent it, before your last change. Check that it’s right.
        </Text>
      ) : null}
      {without ? (
        <Text>
          {without} can’t take this one, so they weren’t asked. Other people nearby can see it.
        </Text>
      ) : null}
      {over ? (
        <Button
          label="Post it again"
          onPress={() =>
            router.push({
              pathname: '/post/[service]',
              params: { service: job.service_id ?? 'other', from: job.id },
            })
          }
        />
      ) : null}
      {worker ? (
        <PersonRow
          person={worker}
          detail={
            state === 'in_progress'
              ? 'Working on it'
              : live.includes(state)
                ? 'Doing this job'
                : over
                  ? 'Was booked for this'
                  : 'Did this job'
          }
          onPress={() => router.push({ pathname: '/worker/[id]', params: { id: worker.user_id } })}
          onMessage={() => chat(worker.user_id)}
        />
      ) : null}
      {state === 'en_route' ? <Arrival job={job.id} name={worker?.name ?? 'They'} /> : null}
      {state === 'open' || state === 'booked' ? (
        <OfferNotices
          why={
            state === 'open'
              ? 'Want to know when someone answers?'
              : 'Want to know when they’re on the way?'
          }
        />
      ) : null}
      <PlanLink plan={job.plan_id} />
      <Safety job={job.id} state={state} />
      <PaymentProblem job={job} view={view} />
      {state === 'in_progress' ? <Timer since={job.state_since} zone={job.time_zone} /> : null}
      {['en_route', 'in_progress'].includes(state)
        ? view.extras
            .filter((x) => x.state === 'asked')
            .map((x) => (
              <ExtraAsked key={x.id} extra={x} name={worker?.name ?? 'They'} again={again} />
            ))
        : null}
      {state === 'completed' && tippable ? (
        <Button
          small
          label={`Tip ${worker?.name ?? 'them'}`}
          onPress={() => router.push({ pathname: '/tip/[job]', params: { job: job.id } })}
        />
      ) : null}
      <Stages job={job} view={view} again={again} mine="customer" />
      <JobPrice job={job} view={view} />
      {state === 'open' ? (
        <>
          <Offers offers={offers} view={view} job={job} onMessage={chat} again={again} />
          <Invite job={job} view={view} />
        </>
      ) : null}
      {over ? <Invite job={job} view={view} over /> : null}
      <Proof view={view} />
      <Facts
        view={view}
        job={{
          ...job,
          when: job.starts_at
            ? `${moment(job.starts_at, job.time_zone)}${job.ends_at && live.includes(state) ? `, until about ${endWords(job.starts_at, job.ends_at, job.time_zone)}` : ''}`
            : windowWords(job.earliest, job.latest, job.time_zone),
          where: `${job.city}, ${job.zip}`,
        }}
        priced={view.money.length > 0}
      />
      <PhotoNotes view={view} name={worker?.name ?? 'them'} />
      {['held', 'open', 'booked'].includes(state) ? (
        <AddJobPhotos job={job.id} kind="job" have={view} again={again} />
      ) : null}
      {state === 'completed' ? <Reviews view={view} onReview={() => note('review')} /> : null}
      {state === 'completed' && worker && job.service_id ? (
        <Button
          small
          kind="secondary"
          label={`Ask ${worker.name} again`}
          onPress={() =>
            router.push({
              pathname: '/post/[service]',
              params: { service: job.service_id ?? 'other', worker: worker.user_id },
            })
          }
        />
      ) : null}
      <Story view={view} />
      {['held', 'open', 'booked', 'en_route'].includes(state) ? (
        <Button
          small
          kind="secondary"
          label={worker ? 'Cancel this booking' : 'Take it down'}
          onPress={() => note('cancel')}
        />
      ) : null}
      {state === 'in_progress' || state === 'submitted' || disputable ? (
        <Button small kind="secondary" label="Report a problem" onPress={() => note('dispute')} />
      ) : null}
      {worker ? (
        <BlockPerson id={worker.user_id} name={worker.name} onDone={() => router.dismissTo('/')} />
      ) : null}
    </Page>
  );
}

const heldWords = {
  tier: 'This one isn’t in our list, so a person checks what it needs before anyone sees it.',
  words: 'Something in the description needs a person to look at it before anyone sees it.',
  license:
    'Work like this can need a state license. We’re confirming the rule where you live before anyone sees it.',
};

type Sort = 'price' | 'stars' | 'soon';

function Offers({
  offers,
  view,
  job,
  onMessage,
  again,
}: {
  offers: Offer[];
  view: JobView;
  job: Job;
  onMessage: (worker: string) => void;
  again: () => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const [sort, setSort] = useState<Sort>('price');
  const { act, busy, problem } = useAct();
  const now = useNow(60_000);
  const stars = (o: Offer) => view.people[o.worker_id]?.stars ?? 0;
  const sorted = [...offers].sort((a, b) =>
    sort === 'price'
      ? a.price_cents - b.price_cents
      : sort === 'stars'
        ? stars(b) - stars(a)
        : a.starts_at.localeCompare(b.starts_at),
  );
  if (offers.length === 0) return null;
  return (
    <View style={{ gap: space.m }}>
      {offers.length > 1 ? (
        <Choices label="Sort offers">
          <Choice label="Price" selected={sort === 'price'} onPress={() => setSort('price')} />
          <Choice label="Rating" selected={sort === 'stars'} onPress={() => setSort('stars')} />
          <Choice label="Soonest" selected={sort === 'soon'} onPress={() => setSort('soon')} />
        </Choices>
      ) : null}
      <Problem text={problem} />
      {sorted.map((o) => {
        const person = view.people[o.worker_id];
        const name = person?.name ?? 'Someone';
        const passed = Date.parse(o.starts_at) < now;
        return (
          <View
            key={o.id}
            style={{
              gap: space.m,
              padding: space.l,
              borderRadius: radius.l,
              borderWidth: 1,
              borderColor: theme.line,
              backgroundColor: theme.raised,
            }}
          >
            <ListRow
              leading={<Avatar id={o.worker_id} name={name} size={48} />}
              title={name}
              detail={`${moment(o.starts_at, job.time_zone)}, about ${lengthWords(o.minutes)}`}
              label={`${name}, ${priceWords(o.price_cents, o.hours)}, ${moment(o.starts_at, job.time_zone)}, ${ratingWords(person?.stars ?? null, person?.reviews ?? 0)}. See their page`}
              onPress={() => router.push({ pathname: '/worker/[id]', params: { id: o.worker_id } })}
              trailing={<Rating stars={person?.stars ?? null} reviews={person?.reviews ?? 0} />}
            />
            <Text kind="title">{priceWords(o.price_cents, o.hours)}</Text>
            {o.stages ? (
              <Text color="muted">
                Paid in {o.stages.length} stages: {listed(o.stages.map((s) => s.title))}
              </Text>
            ) : null}
            {o.message ? <Text>{o.message}</Text> : null}
            {passed ? (
              <Text color="muted">This start time has passed. Ask them for a new one.</Text>
            ) : (
              <Button
                label={`Pick ${name}`}
                onPress={() =>
                  router.push({ pathname: '/accept/[offer]', params: { offer: o.id, job: job.id } })
                }
              />
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
              <View style={{ flexGrow: 1, flexShrink: 1 }}>
                <Button
                  small
                  kind="secondary"
                  label={`Message ${name}`}
                  onPress={() => onMessage(o.worker_id)}
                />
              </View>
              <View style={{ flexGrow: 1, flexShrink: 1 }}>
                <Button
                  small
                  kind="secondary"
                  label="No thanks"
                  busy={busy === o.id}
                  onPress={() =>
                    void act(o.id, () => ask('decline_offer', { offer: o.id })).then(again)
                  }
                />
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** People close by who do this and have not offered yet. Once a job is over, asking one starts a new one. */
function Invite({ job, view, over = false }: { job: Job; view: JobView; over?: boolean }) {
  const router = useRouter();
  const { act, busy, problem } = useAct();
  const [asked, setAsked] = useState<string[]>([]);
  const near = useLoad(
    job.service_id ? `doing:${job.service_id}:${job.zip}` : null,
    async () =>
      (await ask('find_workers', {
        near_zip: job.zip,
        service: job.service_id,
      })) as FoundWorker[],
  );
  const offered = new Set(view.offers.map((o) => o.worker_id));
  const people = (near.data ?? [])
    .filter((w) => w.worker_id !== job.worker_id && (over || !offered.has(w.worker_id)))
    .slice(0, 5);
  const waiting = over
    ? []
    : view.asked.filter((id) => !offered.has(id)).flatMap((id) => view.people[id]?.name ?? []);
  if (people.length === 0 && waiting.length === 0) return null;
  return (
    <Section
      title={over ? 'Ask someone else' : 'Ask someone'}
      detail={
        over
          ? 'You’ll check the details before it’s sent.'
          : 'They get a note that you’d like them for this.'
      }
    >
      {waiting.length > 0 ? <Text>You’ve asked: {waiting.join(', ')}</Text> : null}
      <Problem text={problem} />
      {people.map((w) => {
        const done = !over && [...asked, ...view.asked].includes(w.worker_id);
        return (
          <View
            key={w.worker_id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}
          >
            <View style={{ flex: 1 }}>
              <ListRow
                leading={<Avatar id={w.worker_id} name={w.name} size={48} />}
                title={w.name}
                detail={`${w.stars === null ? 'New here' : `${w.stars.toFixed(1)} stars (${w.reviews})`}, ${within(w.miles)}`}
                label={`${w.name}, ${ratingWords(w.stars, w.reviews)}, ${within(w.miles)}. See their page`}
                onPress={() =>
                  router.push({ pathname: '/worker/[id]', params: { id: w.worker_id } })
                }
              />
            </View>
            <Button
              small
              kind="secondary"
              label={done ? 'Asked' : 'Ask'}
              say={done ? `Asked ${w.name}` : `Ask ${w.name}`}
              disabled={done}
              busy={busy === w.worker_id}
              onPress={() => {
                if (over) {
                  router.push({
                    pathname: '/post/[service]',
                    params: {
                      service: job.service_id ?? 'other',
                      from: job.id,
                      worker: w.worker_id,
                    },
                  });
                  return;
                }
                void act(w.worker_id, () =>
                  ask('invite_worker', { job: job.id, worker: w.worker_id }),
                ).then((ok) => ok && setAsked((now) => [...now, w.worker_id]));
              }}
            />
          </View>
        );
      })}
    </Section>
  );
}

function AddJobPhotos({
  job,
  kind,
  have,
  again,
}: {
  job: string;
  kind: 'job' | 'before' | 'after';
  have: JobView;
  again: () => void;
}) {
  const { act, busy, problem } = useAct();
  // Photos that have not gone yet stay on the phone until they do.
  const { value, change } = useDraft<{ ids: string[] }>(`photos:${job}:${kind}`, { ids: [] });
  const waiting = localPhotos(value.ids);
  const room = 10 - waiting.length - have.photos.filter((p) => p.kind === kind).length;
  const forget = (id: string) => {
    dropPhoto(id);
    change((now) => ({ ids: now.ids.filter((x) => x !== id) }));
  };
  const send = (ids: string[]) =>
    act('photos', async () => {
      for (const id of ids) {
        try {
          await sendPhoto(id, job, kind);
        } catch (error) {
          // One we will never accept is not kept to try again.
          if (refusedFor(error, 'photo_refused')) forget(id);
          throw error;
        }
        forget(id);
      }
    }).then(again);
  return (
    <View style={{ gap: space.s }}>
      {waiting.length > 0 && !busy ? (
        <>
          <Text kind="detail" color="muted">
            {waiting.length} not sent yet
          </Text>
          <Photos photos={waiting} onRemove={forget} />
          <Button
            small
            kind="secondary"
            label="Send now"
            onPress={() => void send(waiting.map((p) => p.id))}
          />
        </>
      ) : null}
      <AddPhotos
        room={room}
        busy={Boolean(busy)}
        onPicked={(ids) => {
          change((now) => ({ ids: [...now.ids, ...ids] }));
          void send([...waiting.map((p) => p.id), ...ids]);
        }}
      />
      {busy ? (
        <Text kind="detail" color="muted" announce="Uploading">
          Uploading
        </Text>
      ) : null}
      <Problem text={problem} />
    </View>
  );
}

function Timer({ since, zone }: { since: string; zone: string }) {
  const now = useNow(1000);
  const seconds = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const shown = `${hours > 0 ? `${hours}:` : ''}${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
  return (
    <View accessible accessibilityLabel={`Started at ${clock(since, zone)}`}>
      <Text kind="hero">{shown}</Text>
      <Text kind="detail" color="muted">
        Since {clock(since, zone)}
      </Text>
    </View>
  );
}

/** Just the time when it ends the same day. */
const endWords = (from: string, to: string, zone: string) =>
  (dayOf(new Date(from), zone) === dayOf(new Date(to), zone) ? clock : moment)(to, zone);

/** Opens the phone's own maps app. */
function openMaps(address: string) {
  const q = encodeURIComponent(address);
  void Linking.openURL(
    process.env.EXPO_OS === 'ios'
      ? `https://maps.apple.com/?daddr=${q}`
      : `https://www.google.com/maps/dir/?api=1&destination=${q}`,
  );
}

function WorkerJob({ view, job, again, stale }: Shared & { job: Job }) {
  const router = useRouter();
  const note = useNote(job.id);
  const { act, busy, problem } = useAct();
  const customer = view.people[job.customer_id];
  const { state } = job;
  useStopSharing(job.id, state);
  const { address } = view;
  const steps: Partial<Record<JobState, ReactNode>> = {
    booked: (
      <>
        <Button
          label="I’m on my way"
          busy={busy === 'head_out'}
          onPress={() => void act('head_out', () => ask('head_out', { job: job.id })).then(again)}
        />
        <Button
          kind="secondary"
          label="I’m here, start now"
          busy={busy === 'start'}
          onPress={() => void act('start', () => ask('start_job', { job: job.id })).then(again)}
        />
      </>
    ),
    en_route: (
      <Button
        label="I’m here, start the job"
        busy={busy === 'start'}
        onPress={() => void act('start', () => ask('start_job', { job: job.id })).then(again)}
      />
    ),
    in_progress: <Button label="It’s done" onPress={() => note('finish')} />,
  };
  // Each stage before the last is handed in on its own, so the whole job can't be ended by mistake.
  const early =
    view.money.filter((p) => p.kind === 'stage' && p.part_state === 'planned').length > 1;
  const step = state === 'in_progress' && early ? undefined : steps[state];
  const street = address?.line1
    ? [address.line1, address.line2, `${address.city}, ${address.state} ${address.zip}`]
        .filter(Boolean)
        .join(', ')
    : null;
  return (
    <Page
      action={
        step ? (
          <>
            <Problem text={problem} />
            {step}
          </>
        ) : undefined
      }
    >
      {stale ? <StaleNote /> : null}
      <Head
        state={stateWords(state, 'worker')}
        title={job.title}
        detail={
          state === 'disputed'
            ? checking(view)
            : job.starts_at
              ? moment(job.starts_at, job.time_zone)
              : undefined
        }
      />
      {customer ? (
        <PersonRow
          person={customer}
          detail="Your customer"
          onMessage={() =>
            router.push({
              pathname: '/chat/[job]/[worker]',
              params: { job: job.id, worker: job.worker_id ?? '' },
            })
          }
        />
      ) : null}
      {state === 'en_route' ? <ShareArrival job={job.id} name={customer?.name ?? 'them'} /> : null}
      <PlanLink plan={job.plan_id} />
      <Safety job={job.id} state={state} />
      {state === 'in_progress' ? <Timer since={job.state_since} zone={job.time_zone} /> : null}
      <Stages job={job} view={view} again={again} mine="worker" />
      {state === 'en_route' || state === 'in_progress' ? (
        <Adding job={job} view={view} name={customer?.name ?? 'They'} again={again} />
      ) : null}
      <JobEarnings job={job} view={view} />
      {address ? (
        <Section title="Where to go">
          {street ? (
            <>
              <Text selectable>{street}</Text>
              {address.access_notes ? (
                <View>
                  <Text kind="detail" color="muted">
                    Getting in
                  </Text>
                  <Text>{address.access_notes}</Text>
                </View>
              ) : null}
              <Button
                small
                kind="secondary"
                icon={MapPin}
                label="Get directions"
                onPress={() => openMaps(street)}
              />
            </>
          ) : (
            <Text color="muted">
              {address.city}, {address.state} {address.zip}. The street address shows{' '}
              {address.shows_at ? moment(address.shows_at, job.time_zone) : 'closer to the start'}.
            </Text>
          )}
        </Section>
      ) : null}
      {state === 'en_route' || state === 'in_progress' ? (
        <Section title="Before photos" detail="Show how it looked when you got there.">
          <Photos photos={view.photos.filter((p) => p.kind === 'before')} job={job.id} />
          <AddJobPhotos job={job.id} kind="before" have={view} again={again} />
        </Section>
      ) : null}
      {state === 'in_progress' || state === 'submitted' ? (
        <Section title="After photos" detail="Proof of good work. The customer sees these.">
          <Photos photos={view.photos.filter((p) => p.kind === 'after')} job={job.id} />
          <AddJobPhotos job={job.id} kind="after" have={view} again={again} />
        </Section>
      ) : null}
      {['completed', 'disputed', 'cancelled'].includes(state) ? <Proof view={view} /> : null}
      <Facts
        view={view}
        job={{
          ...job,
          when: job.starts_at
            ? moment(job.starts_at, job.time_zone)
            : windowWords(job.earliest, job.latest, job.time_zone),
          where: job.city,
        }}
        priced={view.money.length > 0}
      />
      <PhotoNotes view={view} name={customer?.name ?? 'them'} />
      {state === 'completed' ? <Reviews view={view} onReview={() => note('review')} /> : null}
      <Story view={view} />
      {state === 'booked' || state === 'en_route' ? (
        <Button small kind="secondary" label="I can’t do this one" onPress={() => note('cancel')} />
      ) : null}
      {state === 'in_progress' || state === 'submitted' ? (
        <Button small kind="secondary" label="Report a problem" onPress={() => note('dispute')} />
      ) : null}
      {customer ? (
        <BlockPerson
          id={customer.user_id}
          name={customer.name}
          onDone={() => router.dismissTo('/')}
        />
      ) : null}
    </Page>
  );
}

function OpenJob({ view, me, brief, again, stale }: Shared & { brief: Brief }) {
  const router = useRouter();
  const { act, busy, problem } = useAct();
  const mine = view.offers.find((o) => o.id === brief.my_offer && o.state === 'sent');
  const price = brief.price_cents;
  return (
    <Page
      action={
        <>
          <Problem text={problem} />
          {brief.first_come && price !== null ? (
            <Button
              label={`Take it for ${usd(price)}`}
              onPress={() =>
                router.push({ pathname: '/offer/[job]', params: { job: brief.id, take: '1' } })
              }
            />
          ) : null}
          <Button
            kind={brief.first_come && price !== null ? 'secondary' : 'primary'}
            label={mine ? 'Change your offer' : 'Make an offer'}
            onPress={() => router.push({ pathname: '/offer/[job]', params: { job: brief.id } })}
          />
        </>
      }
    >
      {stale ? <StaleNote /> : null}
      <Head
        state={
          mine
            ? `You offered ${usd(mine.price_cents)}`
            : brief.invited
              ? `${brief.customer_name} asked for you`
              : `${brief.asap ? 'Needed now. ' : ''}${brief.first_come ? 'First to say yes gets it' : 'Open for offers'}`
        }
        title={brief.title}
        detail={`${brief.city}, ${within(brief.miles)}`}
      />
      <PersonRow
        person={{
          user_id: brief.customer_name,
          name: brief.customer_name,
          stars: brief.customer_stars,
          reviews: brief.customer_reviews,
        }}
        detail={`Posted ${dayWords(brief.created_at).toLowerCase()}`}
        onMessage={
          mine || brief.invited
            ? () =>
                router.push({
                  pathname: '/chat/[job]/[worker]',
                  params: { job: brief.id, worker: me },
                })
            : undefined
        }
      />
      <Facts
        view={view}
        job={{
          ...brief,
          when: windowWords(brief.earliest, brief.latest, brief.time_zone),
          where: `${brief.city}. You get the address once you’re booked.`,
        }}
      />
      <PhotoNotes view={view} name={brief.customer_name} />
      <Button
        small
        kind="secondary"
        icon={Flag}
        label="Report this job"
        onPress={() =>
          router.push({
            pathname: '/report',
            params: { about: 'job', name: brief.customer_name, job: brief.id },
          })
        }
      />
      {mine ? (
        <Button
          small
          kind="secondary"
          label="Take back your offer"
          busy={busy === 'withdraw'}
          onPress={() =>
            void act('withdraw', () => ask('withdraw_offer', { offer: mine.id })).then(again)
          }
        />
      ) : null}
    </Page>
  );
}
