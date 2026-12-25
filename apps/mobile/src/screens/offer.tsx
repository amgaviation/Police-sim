import { space } from '@illdoit/shared';
import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { useSettings } from '@/lib/catalog';
import { useGate } from '@/lib/gate';
import { useJob, type Brief, type Offer } from '@/lib/jobs';
import { usePro } from '@/lib/pro';
import { useDraft } from '@/lib/saved';
import { addDays, at, clock, clock24, dayOf, dayWords, windowWords, type Day } from '@/lib/time';
import { count, usd } from '@/lib/words';
import { Button, Choice, Choices, MoneyField, Stepper, TextField } from '@/ui/controls';
import { Message, Section, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { FormScreen, Page } from './form';
import { Hours } from './post';
import { useTemplates } from './pro';

const half = 30 * 60_000;
interface StageDraft {
  title: string;
  cents: number | null;
  day: number;
}
const twoStages: StageDraft[] = [
  { title: '', cents: null, day: 0 },
  { title: '', cents: null, day: 1 },
];
const lengths = [30, 60, 120, 180, 240, 480, ...[2, 3, 5, 7, 14].map((days) => days * 1440)];
const lengthName = (m: number) =>
  m >= 1440
    ? count(m / 1440, 'day')
    : m === 480
      ? 'All day'
      : m < 60
        ? '30 min'
        : count(m / 60, 'hour');

/** Every half hour inside the customer's window that has not passed. */
function starts(brief: Brief): Date[] {
  const from = Math.max(new Date(brief.earliest).getTime(), Date.now());
  const to = new Date(brief.latest).getTime();
  const times: Date[] = [];
  for (let t = Math.ceil(from / half) * half; t <= to; t += half) times.push(new Date(t));
  return times.length > 0 || to < Date.now() ? times : [new Date(to)];
}

export function OfferScreen({ job, take }: { job: string; take: boolean }) {
  const { me } = useGate();
  const view = useJob(job, me);
  const brief = view.data?.brief;
  if (!brief) {
    return (
      <Page>
        {view.data || view.problem ? (
          <Message
            title={view.data ? 'This job isn’t open anymore' : 'We can’t load this job'}
            detail={view.problem ?? 'Someone else got it, or it was taken down.'}
            action={{ label: 'Try again', onPress: view.again }}
          />
        ) : (
          <SkeletonRows count={4} label="Loading the job" />
        )}
      </Page>
    );
  }
  const last = view.data?.offers.find((o) => o.id === brief.my_offer);
  return <OfferForm brief={brief} take={take} last={last ?? null} />;
}

function OfferForm({ brief, take, last }: { brief: Brief; take: boolean; last: Offer | null }) {
  const router = useRouter();
  const settings = useSettings().data;
  const { act, busy, problem, setProblem } = useAct();
  const hourly = brief.pricing === 'hourly';
  const asked = brief.price_cents;
  const total = last?.price_cents ?? asked;
  const over = last?.hours ?? brief.hours;
  // Kept on the phone until it is sent. The ID stays the same only while the offer does, so a resend never doubles it.
  const { value, change, clear, ready } = useDraft(`offer:${brief.id}:${take ? 'take' : ''}`, {
    id: randomUUID(),
    tried: '',
    hours: last?.hours ?? brief.hours ?? 2,
    rate: total === null ? null : hourly && over ? Math.round(total / over) : total,
    minutes: last?.minutes ?? 60,
    // For work over a day. Each has the day it starts on, counting from the first.
    stages: last?.stages
      ? last.stages.map((s) => ({
          title: s.title,
          cents: s.cents,
          day: Math.round((Date.parse(s.starts_at) - Date.parse(last.starts_at)) / 86_400_000),
        }))
      : twoStages,
    message: last?.message ?? '',
    start: null as string | null,
  });
  const { hours, rate, minutes, message } = value;
  const zone = brief.time_zone;
  const times = starts(brief);
  const start = times.find((t) => t.toISOString() === value.start);
  const days = [...new Set(times.map((t) => dayOf(t, zone)))];
  const [picked, setPicked] = useState<Day>();
  const day = picked ?? (start ? dayOf(start, zone) : days[0]);
  // A card can only be held for a few days, so longer work is priced and paid in stages.
  const staged = !take && !hourly && minutes > 1440;
  const stages = staged ? value.stages.filter((s) => s.day < minutes / 1440) : [];
  const price = take
    ? asked
    : staged
      ? stages.reduce((sum, s) => sum + (s.cents ?? 0), 0) || null
      : rate === null
        ? null
        : Math.round(hourly ? rate * hours : rate);
  const pro = usePro().data?.on ?? false;
  const templates = useTemplates(pro && !take).data ?? [];
  const share = pro ? settings?.commission_pro_bps : settings?.commission_bps;
  const cut = share !== undefined && price !== null ? Math.round((price * share) / 10_000) : null;

  const send = async () => {
    if (!start) {
      setProblem('Pick when you can start.');
      return;
    }
    if (price === null || price < 500) {
      setProblem('The total has to be at least $5.');
      return;
    }
    if (staged) {
      if (stages.length < 2) {
        setProblem('Split the work into at least two stages.');
        return;
      }
      if (stages.some((s) => s.title.trim().length < 3)) {
        setProblem('Say what gets done in each stage.');
        return;
      }
      if (stages.some((s) => (s.cents ?? 0) < 500)) {
        setProblem('Each stage has to be at least $5.');
        return;
      }
    }
    // The same time of day on the clock at the address, even if the clocks change in between.
    const [hour, minute] = clock24(start, zone);
    const offer = {
      job: brief.id,
      price,
      job_hours: hourly ? hours : null,
      start: start.toISOString(),
      minutes,
      message,
      ...(staged && {
        stages: stages.map((s) => ({
          title: s.title.trim(),
          cents: s.cents ?? 0,
          starts_at:
            s.day === 0
              ? start.toISOString()
              : at(addDays(dayOf(start, zone), s.day), hour, minute, zone).toISOString(),
        })),
      }),
    };
    const tried = JSON.stringify(offer);
    const id = value.tried && value.tried !== tried ? randomUUID() : value.id;
    if (!take) change({ id, tried });
    const done = await act('send', () =>
      take
        ? ask('take_job', { job: brief.id, start: start.toISOString(), seen_price: price })
        : ask('make_offer', { new_id: id, ...offer }),
    );
    if (!done) return;
    await clear().catch(() => undefined);
    router.dismissTo({ pathname: '/job/[id]', params: { id: brief.id } });
  };
  if (!ready) {
    return (
      <Page>
        <SkeletonRows count={4} label="Loading your offer" />
      </Page>
    );
  }
  return (
    <FormScreen
      title={take ? 'Take this job' : 'Your offer'}
      detail={`${brief.title}. ${windowWords(brief.earliest, brief.latest, zone)}`}
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : cut !== null && price !== null ? (
            <Text kind="detail" color="muted">
              You keep {usd(price - cut)} after our {(share ?? 0) / 100}%
            </Text>
          ) : null}
          <Button
            label={
              busy
                ? 'Sending'
                : take
                  ? `Take it for ${usd(price ?? 0)}`
                  : price === null
                    ? 'Send offer'
                    : `Offer ${usd(price)}`
            }
            busy={Boolean(busy)}
            onPress={() => void send()}
          />
        </>
      }
    >
      <Section title="When can you start?">
        {days.length > 1 ? (
          <Choices label="Day">
            {days.map((d) => (
              <Choice
                key={d}
                label={dayWords(at(d, 12, 0, zone), zone)}
                selected={d === day}
                onPress={() => {
                  setPicked(d);
                  change({ start: null });
                }}
              />
            ))}
          </Choices>
        ) : null}
        {times.length > 0 ? (
          <Choices label="Start time">
            {times
              .filter((t) => dayOf(t, zone) === day)
              .map((t) => (
                <Choice
                  key={t.toISOString()}
                  label={clock(t, zone)}
                  basis={92}
                  selected={t.getTime() === start?.getTime()}
                  onPress={() => {
                    change({ start: t.toISOString() });
                    setProblem(undefined);
                  }}
                />
              ))}
          </Choices>
        ) : (
          <Text color="muted">The time for this job has passed.</Text>
        )}
      </Section>
      {take ? (
        <Text>
          Say yes and it’s yours. You’ll see the street address{' '}
          {settings?.address_reveal_hours ?? 24} hours before the start.
        </Text>
      ) : (
        <>
          <Section title="Your price">
            {staged ? null : (
              <MoneyField
                label={hourly ? 'Per hour' : 'For the whole job'}
                value={rate}
                onChange={(next) => change({ rate: next })}
                detail={
                  asked === null
                    ? 'They’re open to offers'
                    : `They offered ${usd(asked)}${brief.hours ? ` for ${count(brief.hours, 'hour')}` : ''}`
                }
              />
            )}
            {hourly ? (
              <Hours value={hours} onChange={(next) => change({ hours: next })} />
            ) : (
              <>
                <Text kind="strong">How long will it take?</Text>
                <Choices label="How long it takes">
                  {lengths.map((m) => (
                    <Choice
                      key={m}
                      label={lengthName(m)}
                      basis={92}
                      selected={m === minutes}
                      onPress={() => change({ minutes: m })}
                    />
                  ))}
                </Choices>
              </>
            )}
          </Section>
          {staged ? (
            <StageList
              stages={stages}
              days={minutes / 1440}
              asked={asked}
              onChange={(next) => {
                change({ stages: next });
                setProblem(undefined);
              }}
            />
          ) : null}
          {templates.length > 0 ? (
            <View style={{ gap: space.s }}>
              <Text kind="strong">Start from a saved message</Text>
              <Choices label="Saved messages">
                {templates.map((t) => (
                  <Choice
                    key={t.id}
                    label={t.name}
                    basis={130}
                    selected={t.message === message}
                    onPress={() => change({ message: t.message })}
                  />
                ))}
              </Choices>
            </View>
          ) : null}
          <TextField
            label="Say hello (optional)"
            hint="How you’d do it, what you’ll bring"
            value={message}
            onChange={(next) => change({ message: next })}
            lines={3}
            maxLength={500}
            autoCapitalize="sentences"
          />
        </>
      )}
    </FormScreen>
  );
}

/** Splits longer work into parts, each with its own price and day. */
function StageList({
  stages,
  days,
  asked,
  onChange,
}: {
  stages: StageDraft[];
  days: number;
  asked: number | null;
  onChange: (next: StageDraft[]) => void;
}) {
  const edit = (i: number, next: Partial<StageDraft>) =>
    onChange(stages.map((s, n) => (n === i ? { ...s, ...next } : s)));
  const latest = stages.at(-1)?.day ?? -1;
  return (
    <Section
      title="Stages"
      detail={`Work over a day is paid in stages, so you’re paid as you go.${asked === null ? '' : ` They offered ${usd(asked)} in all.`}`}
    >
      {stages.map((s, i) => {
        const after = stages[i - 1]?.day ?? -1;
        const before = stages[i + 1]?.day ?? days;
        return (
          <View key={i} style={{ gap: space.m, paddingBottom: space.m }}>
            <TextField
              label={`Stage ${i + 1}: what gets done?`}
              hint={i === 0 ? 'Take out the old deck' : 'Build the new one'}
              value={s.title}
              onChange={(title) => edit(i, { title })}
              maxLength={60}
              autoCapitalize="sentences"
            />
            <MoneyField
              label={`Price for stage ${i + 1}`}
              value={s.cents}
              onChange={(cents) => edit(i, { cents })}
            />
            {i > 0 && before - after > 2 ? (
              <View style={{ flexDirection: 'row' }}>
                <Stepper
                  label={`start day of stage ${i + 1}`}
                  spread
                  value={s.day + 1}
                  text={`Starts on day ${s.day + 1}`}
                  min={after + 2}
                  max={before}
                  step={1}
                  onChange={(day) => edit(i, { day: day - 1 })}
                />
              </View>
            ) : i > 0 ? (
              <Text color="muted">Starts on day {s.day + 1}</Text>
            ) : null}
            {stages.length > 2 && i === stages.length - 1 ? (
              <Button
                small
                kind="secondary"
                label={`Remove stage ${i + 1}`}
                onPress={() => onChange(stages.slice(0, -1))}
              />
            ) : null}
          </View>
        );
      })}
      {stages.length < 10 && latest + 1 < days ? (
        <Button
          small
          kind="secondary"
          label="Add a stage"
          onPress={() => onChange([...stages, { title: '', cents: null, day: latest + 1 }])}
        />
      ) : null}
    </Section>
  );
}
