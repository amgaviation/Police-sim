import { space } from '@illdoit/shared';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import MapPin from 'lucide-react-native/icons/map-pin';
import { useState } from 'react';
import { View } from 'react-native';
import { ask, rows } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { backend } from '@/lib/backend';
import { useService, useSettings, type FoundWorker, type ServiceInfo } from '@/lib/catalog';
import { useGate } from '@/lib/gate';
import type { Answers } from '@/lib/jobs';
import { useLoad } from '@/lib/load';
import { cancelWords, useCards } from '@/lib/money';
import { dropPhoto } from '@/lib/photo-files';
import { sendPhoto } from '@/lib/photos';
import { refusedFor } from '@/lib/problems';
import { useDraft, useSaved } from '@/lib/saved';
import {
  addDays,
  at,
  clock,
  dayOf,
  dayWords,
  elsewhere,
  lengthWords,
  moment,
  type Day,
} from '@/lib/time';
import { goingRate, count, pricingNames, usd } from '@/lib/words';
import { Button, Choice, Choices, MoneyField, Stepper, TextField } from '@/ui/controls';
import { AddPhotos, DayPicker, localPhotos, Photos } from '@/ui/pickers';
import { ListRow, Message, Section, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { useAddresses } from './address';
import { PayWith } from './cards';
import { Page, PageTitle } from './form';
import { Questions } from './questions';

const parts = [
  ['Morning', 8, 12],
  ['Afternoon', 12, 17],
  ['Evening', 17, 21],
  ['Any time', 8, 21],
] as const;
type Part = (typeof parts)[number][0];
const partOver = (day: Day, part: Part, zone?: string) => {
  const found = parts.find(([name]) => name === part);
  // Leave at least half an hour for someone to answer.
  return at(day, found?.[2] ?? 21, 0, zone).getTime() < Date.now() + 30 * 60_000;
};
function firstDay(zone?: string): Day {
  const today = dayOf(new Date(), zone);
  return partOver(today, 'Any time', zone) ? addDays(today, 1) : today;
}

interface Draft {
  id: string;
  title: string;
  details: string;
  answers: Answers;
  day: Day | null;
  part: Part;
  start: string | null;
  address: string | null;
  pricing: string | null;
  price: number | null;
  hours: number;
  firstCome: boolean;
  photos: string[];
}

const something: ServiceInfo = {
  id: 'other',
  name: 'Something else',
  tier: 2,
  pricing: ['fixed', 'hourly', 'offers'],
  questions: [],
  photos: ['What needs doing', 'The space around it'],
};

/** What someone charges for one service, and whether they can be booked on the spot. */
interface Rate {
  pricing: string;
  rate_cents: number | null;
  instant_book: boolean;
  minutes: number;
}

export function PostScreen({
  service: id,
  title,
  worker,
  book,
  from,
}: {
  service: string;
  /** What they typed in search, for a job that fits nothing in the catalog. */
  title?: string | undefined;
  /** Someone to ask for by name. */
  worker?: string | undefined;
  /** Book that person now instead of asking. */
  book: boolean;
  /** One of their own jobs to post again. */
  from?: string | undefined;
}) {
  const other = id === 'other';
  const found = useService(other ? null : id);
  const router = useRouter();
  const service = other ? something : found.data;
  const who = useLoad(worker ? `booking:${worker}:${id}` : null, async () => {
    const [[page], rates] = await Promise.all([
      ask('worker_page', { worker: worker ?? '', near_zip: null }),
      loadRates(worker ?? ''),
    ]);
    return { name: page?.name ?? null, rate: rates.find((r) => r.service_id === id) ?? null };
  });
  const old = useLoad(
    from ? `again:${from}` : null,
    async () =>
      (
        await rows(
          backend
            .from('jobs')
            .select('title, details, answers, zip, pricing, price_cents, hours, first_come')
            .eq('id', from ?? ''),
        )
      )[0] ?? null,
  );
  const waiting = !service || (worker && !who.data) || (from && old.data === undefined);
  const problem = found.problem ?? who.problem ?? old.problem;
  if (problem && waiting) {
    return (
      <Page>
        <Message
          announce
          title="We can’t load this job"
          detail={problem}
          action={{
            label: 'Try again',
            onPress: () => {
              found.again();
              who.again();
              old.again();
            },
          }}
        />
      </Page>
    );
  }
  if (service === null || (worker && who.data?.name === null)) {
    return (
      <Page>
        <Message
          title={service === null ? 'This job isn’t offered' : 'This person isn’t taking jobs'}
          detail="Search for something close to it, or describe it in your own words."
          action={{ label: 'Back to the block', onPress: () => router.dismissTo('/') }}
        />
      </Page>
    );
  }
  if (!service || waiting) {
    return (
      <Page>
        <SkeletonRows count={5} label="Loading the job" />
      </Page>
    );
  }
  const rate = who.data?.rate ?? null;
  return (
    <PostForm
      service={service}
      title={title ?? ''}
      worker={worker && who.data?.name ? { id: worker, name: who.data.name, rate } : null}
      book={book && rate?.instant_book === true}
      from={from ?? null}
      again={
        old.data
          ? {
              title: old.data.title,
              details: old.data.details,
              answers: old.data.answers as Answers,
              zip: old.data.zip,
              pricing: old.data.pricing,
              price:
                old.data.price_cents !== null && old.data.pricing === 'hourly' && old.data.hours
                  ? Math.round(old.data.price_cents / old.data.hours)
                  : old.data.price_cents,
              hours: old.data.hours ?? 2,
              firstCome: old.data.first_come,
            }
          : null
      }
    />
  );
}

export async function loadRates(worker: string) {
  const { data, error } = await backend
    .from('worker_services')
    .select('service_id, pricing, rate_cents, instant_book, minutes, services(name)')
    .eq('worker_id', worker);
  if (error) throw error;
  return data;
}

function PostForm({
  service,
  title,
  worker,
  book,
  from,
  again,
}: {
  service: ServiceInfo;
  title: string;
  worker: { id: string; name: string; rate: Rate | null } | null;
  book: boolean;
  from: string | null;
  /** What the old job said, and roughly where it was. */
  again: (Partial<Draft> & { zip: string }) | null;
}) {
  const router = useRouter();
  const gate = useGate();
  const { zip, noteDraft } = useSaved();
  const other = service.id === 'other';
  const { value, change, clear, ready } = useDraft<Draft>(
    `post:${[service.id, worker?.id, book ? 'book' : '', from, title].join(':')}`,
    {
      id: randomUUID(),
      title,
      details: '',
      answers: {},
      day: null,
      part: 'Any time',
      start: null,
      address: null,
      pricing: null,
      price: null,
      hours: 2,
      firstCome: false,
      photos: [],
      ...again,
    },
  );
  // Kept out of the saved draft: people put gate codes here.
  const [access, setAccess] = useState('');
  const photos = localPhotos(value.photos);
  const { act, busy, problem, setProblem } = useAct();
  const settings = useSettings();
  const cards = useCards();
  const addresses = useAddresses();
  const near = useLoad(
    zip && !other && !book ? `doing:${service.id}:${zip}` : null,
    async () =>
      (await ask('find_workers', { near_zip: zip, service: service.id })) as FoundWorker[],
  );

  const edit = (next: Partial<Draft>) => {
    change(next);
    setProblem(undefined);
    noteDraft({
      service: service.id,
      title: other ? next.title || value.title || 'Something else' : service.name,
      worker: worker?.id ?? null,
      book,
      phrase: title,
      from,
    });
  };

  const place =
    addresses.data?.find((a) => a.id === value.address) ??
    addresses.data?.find((a) => a.zip === again?.zip) ??
    addresses.data?.[0];
  // Times are the ones at the address, wherever this phone is.
  const clocks = useLoad(place ? `zone:${place.zip}` : null, () =>
    ask('zip_zone', { zip: place?.zip ?? '' }),
  );
  const zone = clocks.data ?? undefined;
  const today = dayOf(new Date(), zone);
  const savedDay = value.day && value.day >= today ? value.day : null;
  const day = savedDay ?? firstDay(zone);
  const open = parts.filter(([name]) => !partOver(day, name, zone));
  const part = open.some(([name]) => name === value.part) ? value.part : (open.at(-1)?.[0] ?? null);
  const ways = service.pricing.includes('offers')
    ? service.pricing
    : [...service.pricing, 'offers'];
  const pricing =
    value.pricing && ways.includes(value.pricing) ? value.pricing : (ways[0] ?? 'offers');
  const hourly = book ? worker?.rate?.pricing === 'hourly' : pricing === 'hourly';
  const each = book ? (worker?.rate?.rate_cents ?? 0) : value.price;
  const price =
    !book && pricing === 'offers'
      ? null
      : each === null
        ? undefined
        : Math.round(hourly ? each * value.hours : each);
  const fee = settings.data?.customer_fee_cents;
  const minutes = hourly ? value.hours * 60 : (worker?.rate?.minutes ?? 60);
  const range = goingRate(near.data ?? [], pricing);

  if (!ready) {
    return (
      <Page>
        <SkeletonRows count={5} label="Loading the job" />
      </Page>
    );
  }

  // These book someone right away, so there has to be a card. Otherwise it's asked for when they pick an offer.
  const paying = book || (value.firstCome && price !== null);
  const carded = cards.data?.some((c) => c.chosen) ?? false;

  const missing = (): string | null => {
    if (other && value.title.trim().length < 4) return 'Say what you need done in a few words.';
    if (other && value.details.trim().length < 10) return 'Add a sentence or two about the job.';
    if (!place) return 'Add the address where the job is.';
    if (!zone) {
      clocks.again();
      return 'We’re still checking the time at that address. Try again in a moment.';
    }
    if (book && !value.start) return 'Pick a start time.';
    if (!book && !part) return 'Pick another day.';
    if (price === undefined) return 'Set your price, or pick Open to offers.';
    if (price !== null && price < 500) return 'The total has to be at least $5.';
    if (fee === undefined) return 'We’re still loading the full price. Try again in a moment.';
    return null;
  };
  const send = async () => {
    if (!gate.pass()) return;
    const lack = missing();
    if (lack) {
      setProblem(lack);
      return;
    }
    if (paying && !carded) {
      if (cards.data) router.push('/card');
      else cards.again();
      return;
    }
    const result = { lost: 0, early: false, without: false };
    const sent = await act('post', async () => {
      const shared = {
        new_id: value.id,
        service: other ? null : service.id,
        details: value.details,
        answers: value.answers as never,
        address: place?.id ?? '',
        access_notes: access,
      };
      // It arrived earlier without this phone hearing back. Open what was sent rather than post a second one.
      const sentBefore = (error: unknown) => {
        if (!refusedFor(error, 'already_sent')) throw error;
        result.early = true;
      };
      if (book && worker) {
        await ask('book_worker', {
          ...shared,
          worker: worker.id,
          start: value.start ?? '',
          job_hours: hourly ? value.hours : null,
          seen_total: (price ?? 0) + (fee ?? 0),
        }).catch(sentBefore);
      } else {
        const [, opens, closes] = parts.find(([name]) => name === part) ?? parts[3];
        await ask('post_job', {
          ...shared,
          title: value.title,
          earliest: at(day, opens, 0, zone).toISOString(),
          latest: at(day, closes, 0, zone).toISOString(),
          pricing,
          price: price ?? null,
          job_hours: hourly ? value.hours : null,
          first_come: value.firstCome && price !== null,
          invite: worker ? [worker.id] : [],
        }).catch(sentBefore);
        if (worker) {
          const asked = await rows(
            backend.from('job_invites').select('worker_id').eq('job_id', value.id),
          ).catch(() => null);
          result.without = asked !== null && !asked.some((i) => i.worker_id === worker.id);
        }
      }
      // The job is in. A photo that fails now can be added again from the job itself.
      for (const photo of photos) {
        await sendPhoto(photo.id, value.id, 'job').catch(() => result.lost++);
      }
    });
    if (!sent) return;
    value.photos.forEach(dropPhoto);
    await clear().catch(() => undefined);
    noteDraft(null);
    router.dismissTo('/');
    router.push({
      pathname: '/job/[id]',
      params: {
        id: value.id,
        ...(result.lost ? { lost: String(result.lost) } : {}),
        ...(result.early ? { early: '1' } : {}),
        ...(result.without && worker ? { without: worker.name } : {}),
      },
    });
  };

  const label = () => {
    if (busy) return photos.length > 0 ? 'Sending it all' : 'Sending';
    if (!gate.joined) return book ? 'Sign in to book' : 'Sign in to post';
    if (!gate.ready) return 'Add your phone number';
    if (paying && cards.data && !carded && price) return `Add a card to ${book ? 'book' : 'post'}`;
    const total = price ? ` for ${usd(price + (fee ?? 0))} total` : '';
    if (book) return `Book ${worker?.name ?? ''}${total}`;
    return price === null ? 'Post and get offers' : `Post${total}`;
  };

  return (
    <Page
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : fee ? (
            <Text kind="detail" color="muted">
              {price
                ? `${usd(price)} for the job and a ${usd(fee)} service fee`
                : `A ${usd(fee)} service fee is added to the offer you pick`}
            </Text>
          ) : null}
          <Button label={label()} busy={Boolean(busy)} onPress={() => void send()} />
        </>
      }
    >
      <PageTitle
        title={other ? 'What do you need done?' : service.name}
        detail={
          book
            ? `Booking ${worker?.name ?? ''}. They’ve agreed to be booked at their open times.`
            : worker
              ? `${worker.name} will be asked first. Others nearby can offer too.`
              : undefined
        }
      />
      {other ? (
        <TextField
          label="The job in a few words"
          hint="Take down an old swing set"
          value={value.title}
          onChange={(text) => edit({ title: text })}
          maxLength={80}
          autoCapitalize="sentences"
        />
      ) : null}
      <Questions
        questions={service.questions}
        answers={value.answers}
        onChange={(answers) => edit({ answers })}
      />
      <TextField
        label={other ? 'Tell them about it' : 'Anything else they should know?'}
        hint={other ? 'How big it is, what’s in the way, what you already have' : undefined}
        value={value.details}
        onChange={(text) => edit({ details: text })}
        lines={3}
        maxLength={1000}
        autoCapitalize="sentences"
      />
      <Section
        title="Photos and video"
        detail={
          service.photos.length > 0
            ? `Helpful to show: ${service.photos.join(', ').toLowerCase()}`
            : 'A photo or short video gets you better offers'
        }
      >
        <Photos
          photos={photos}
          onRemove={(gone) => {
            dropPhoto(gone);
            edit({ photos: value.photos.filter((id) => id !== gone) });
          }}
        />
        <AddPhotos
          room={10 - photos.length}
          busy={Boolean(busy)}
          onPicked={(ids) => change((now) => ({ photos: [...now.photos, ...ids] }))}
        />
      </Section>

      <Section title="Where?">
        {!gate.joined ? (
          <Text color="muted">
            You’ll add the address after you sign in. Workers see it only once they’re booked.
          </Text>
        ) : addresses.data ? (
          <>
            {addresses.data.length > 0 ? (
              <Choices label="Address">
                {addresses.data.map((a) => (
                  <Choice
                    key={a.id}
                    caption={a.label}
                    label={a.line1}
                    basis={150}
                    selected={a.id === place?.id}
                    onPress={() => edit({ address: a.id })}
                  />
                ))}
              </Choices>
            ) : null}
            <Button
              small
              kind="secondary"
              icon={MapPin}
              label={addresses.data.length > 0 ? 'Add another place' : 'Add the address'}
              onPress={() => router.push('/address')}
            />
            <TextField
              label="How to get in, if they need to know"
              hint="Side gate, code, where to park"
              value={access}
              onChange={setAccess}
              maxLength={500}
              lines={1}
              autoCapitalize="sentences"
            />
            <Text kind="detail" color="muted">
              Only the person you book sees this and your address.
            </Text>
          </>
        ) : addresses.problem ? (
          <ListRow
            title="We can’t load your places"
            detail={`${addresses.problem} Tap to try again`}
            label="We can’t load your places. Try again"
            onPress={addresses.again}
          />
        ) : (
          <SkeletonRows count={1} label="Loading your places" />
        )}
      </Section>

      {hourly && book ? (
        <Hours value={value.hours} onChange={(hours) => edit({ hours, start: null })} />
      ) : null}

      <Section title="When?">
        <DayPicker day={day} zone={zone} onChange={(next) => edit({ day: next, start: null })} />
        {book && worker ? (
          <OpenTimes
            worker={worker}
            day={day}
            minutes={minutes}
            zone={zone}
            start={value.start}
            onDay={(next) => edit({ day: next, start: null })}
            onStart={(start) => edit({ start })}
          />
        ) : open.length > 0 ? (
          <Choices label="Time of day">
            {open.map(([name, from, to]) => (
              <Choice
                key={name}
                label={name}
                caption={`${clock(at(day, from))} to ${clock(at(day, to))}`}
                basis={150}
                selected={name === part}
                onPress={() => edit({ day, part: name })}
              />
            ))}
          </Choices>
        ) : (
          <Text color="muted">Today is nearly over. Pick another day.</Text>
        )}
        {zone && elsewhere(zone) ? (
          <Text kind="detail" color="muted">
            Times are on the clock at the address, not this phone’s.
          </Text>
        ) : null}
      </Section>

      {book ? (
        <Section title="Price">
          <Text>
            {worker?.name} charges {usd(each ?? 0)}
            {hourly
              ? ` an hour. That’s ${usd(price ?? 0)} for ${count(value.hours, 'hour')}.`
              : ` for this, and sets aside ${lengthWords(minutes)}.`}
          </Text>
        </Section>
      ) : (
        <Section title="Your price">
          <Choices label="How you’ll pay">
            {ways.map((way) => (
              <Choice
                key={way}
                label={pricingNames[way] ?? way}
                basis={130}
                selected={way === pricing}
                onPress={() => edit({ pricing: way })}
              />
            ))}
          </Choices>
          {pricing === 'offers' ? (
            <Text color="muted">
              People nearby tell you their price. You compare them and pick, or pick nobody.
            </Text>
          ) : (
            <>
              <MoneyField
                label={hourly ? 'Pay per hour' : pricing === 'per_visit' ? 'Pay per visit' : 'Pay'}
                value={value.price}
                onChange={(next) => edit({ price: next })}
                detail={
                  range
                    ? `People near ${zip ?? 'you'} charge ${range.low === range.high ? usd(range.low) : `${usd(range.low)} to ${usd(range.high)}`}`
                    : undefined
                }
              />
              {hourly ? <Hours value={value.hours} onChange={(hours) => edit({ hours })} /> : null}
              <View style={{ gap: space.s, marginTop: space.s }}>
                <Text kind="strong">Who gets the job?</Text>
                <Choices label="Who gets the job">
                  <Choice
                    label="I’ll pick"
                    caption="Compare offers"
                    basis={150}
                    selected={!value.firstCome}
                    onPress={() => edit({ firstCome: false })}
                  />
                  <Choice
                    label="First to say yes"
                    caption="Booked right away"
                    basis={150}
                    selected={value.firstCome}
                    onPress={() => edit({ firstCome: true })}
                  />
                </Choices>
                {value.firstCome ? (
                  <Text kind="detail" color="muted">
                    Only people who’ve passed the checks for this job can take it. They see your
                    address {settings.data?.address_reveal_hours ?? 24} hours before the start.
                  </Text>
                ) : null}
              </View>
            </>
          )}
        </Section>
      )}
      {gate.ready && paying ? (
        <Section title="How you’ll pay">
          <PayWith cards={cards} />
          <Text kind="detail" color="muted">
            Your card is held shortly before the start and charged when the work is done.{' '}
            {cancelWords(settings.data, book ? value.start : null, zone ?? '')}
          </Text>
        </Section>
      ) : null}
      {book && value.start ? (
        <Text kind="strong" color="accent">
          {moment(value.start, zone)}
        </Text>
      ) : null}
    </Page>
  );
}

export function Hours({ value, onChange }: { value: number; onChange: (hours: number) => void }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: space.s,
      }}
    >
      <Text kind="strong">How many hours?</Text>
      <Stepper
        label="hours"
        value={value}
        text={String(value)}
        min={0.5}
        max={12}
        step={0.5}
        onChange={onChange}
      />
    </View>
  );
}

/** The start times someone has open on a day, or a jump to their next open day. */
function OpenTimes({
  worker,
  day,
  minutes,
  zone,
  start,
  onDay,
  onStart,
}: {
  worker: { id: string; name: string };
  day: Day;
  minutes: number;
  zone: string | undefined;
  start: string | null;
  onDay: (day: Day) => void;
  onStart: (start: string) => void;
}) {
  const times = useLoad(`open:${worker.id}:${day}:${minutes}`, () =>
    ask('open_times', { worker: worker.id, minutes, from_day: day, days: 14 }),
  );
  const all = times.data ?? [];
  const here = all.filter((time) => dayOf(new Date(time), zone) === day);
  const next = all.find((time) => dayOf(new Date(time), zone) > day);
  if (times.problem && !times.data) return <Text color="muted">{times.problem}</Text>;
  if (!times.data) return <SkeletonRows count={1} label="Loading open times" />;
  if (here.length > 0) {
    return (
      <Choices label="Start time">
        {here.map((time) => (
          <Choice
            key={time}
            label={clock(time, zone)}
            basis={92}
            selected={time === start}
            onPress={() => onStart(time)}
          />
        ))}
      </Choices>
    );
  }
  return (
    <View style={{ gap: space.s }}>
      <Text color="muted">
        {next
          ? `${worker.name} has nothing open that day.`
          : `${worker.name} has nothing open in the two weeks from that day.`}
      </Text>
      {next ? (
        <Button
          small
          kind="secondary"
          label={`Next open day: ${dayWords(next, zone)}`}
          onPress={() => onDay(dayOf(new Date(next), zone))}
        />
      ) : null}
    </View>
  );
}
