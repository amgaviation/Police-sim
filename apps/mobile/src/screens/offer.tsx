import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ask } from '@/lib/ask';
import { useAct } from '@/lib/act';
import { useSettings } from '@/lib/catalog';
import { useGate } from '@/lib/gate';
import { useJob, type Brief } from '@/lib/jobs';
import { addDays, at, clock, dayOf, dayWords, windowWords, type Day } from '@/lib/time';
import { count, usd } from '@/lib/words';
import { Button, Choice, Choices, MoneyField, TextField } from '@/ui/controls';
import { Message, Section, SkeletonRows } from '@/ui/surfaces';
import { Text } from '@/ui/text';
import { FormScreen, Page } from './form';
import { Hours } from './post';

const half = 30 * 60_000;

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
  return (
    <OfferForm
      brief={brief}
      take={take}
      last={last ? { price: last.price_cents, hours: last.hours, message: last.message } : null}
    />
  );
}

function OfferForm({
  brief,
  take,
  last,
}: {
  brief: Brief;
  take: boolean;
  last: { price: number; hours: number | null; message: string } | null;
}) {
  const router = useRouter();
  const settings = useSettings().data;
  const { act, busy, problem, setProblem } = useAct();
  const [id] = useState(randomUUID);
  const hourly = brief.pricing === 'hourly';
  const asked = brief.price_cents;
  const [hours, setHours] = useState(last?.hours ?? brief.hours ?? 2);
  const [rate, setRate] = useState<number | null>(() => {
    const total = last?.price ?? asked;
    const over = last?.hours ?? brief.hours;
    return total === null ? null : hourly && over ? Math.round(total / over) : total;
  });
  const [minutes, setMinutes] = useState(60);
  const [message, setMessage] = useState(last?.message ?? '');
  const times = starts(brief);
  const [start, setStart] = useState<Date>();
  const days = [...new Set(times.map(dayOf))];
  const [day, setDay] = useState<Day>(days[0] ?? addDays(dayOf(new Date()), 0));
  const price = take ? asked : rate === null ? null : Math.round(hourly ? rate * hours : rate);
  const cut =
    settings && price !== null ? Math.round((price * settings.commission_bps) / 10_000) : null;

  const send = async () => {
    if (!start) {
      setProblem('Pick when you can start.');
      return;
    }
    if (price === null || price < 500) {
      setProblem('The total has to be at least $5.');
      return;
    }
    const done = await act('send', () =>
      take
        ? ask('take_job', { job: brief.id, start: start.toISOString(), seen_price: price })
        : ask('make_offer', {
            new_id: id,
            job: brief.id,
            price,
            job_hours: hourly ? hours : null,
            start: start.toISOString(),
            minutes,
            message,
          }),
    );
    if (done) router.back();
  };
  return (
    <FormScreen
      title={take ? 'Take this job' : 'Your offer'}
      detail={`${brief.title}. ${windowWords(brief.earliest, brief.latest)}`}
      action={
        <>
          {problem ? (
            <Text kind="detail" color="danger" announce={problem}>
              {problem}
            </Text>
          ) : cut !== null && price !== null ? (
            <Text kind="detail" color="muted">
              You keep {usd(price - cut)} after our {(settings?.commission_bps ?? 0) / 100}%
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
                label={dayWords(at(d, 12))}
                selected={d === day}
                onPress={() => {
                  setDay(d);
                  setStart(undefined);
                }}
              />
            ))}
          </Choices>
        ) : null}
        {times.length > 0 ? (
          <Choices label="Start time">
            {times
              .filter((t) => dayOf(t) === day)
              .map((t) => (
                <Choice
                  key={t.toISOString()}
                  label={clock(t)}
                  basis={92}
                  selected={t.getTime() === start?.getTime()}
                  onPress={() => {
                    setStart(t);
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
            <MoneyField
              label={hourly ? 'Per hour' : 'For the whole job'}
              value={rate}
              onChange={setRate}
              detail={
                asked === null
                  ? 'They’re open to offers'
                  : `They offered ${usd(asked)}${brief.hours ? ` for ${count(brief.hours, 'hour')}` : ''}`
              }
            />
            {hourly ? (
              <Hours value={hours} onChange={setHours} />
            ) : (
              <>
                <Text kind="strong">How long will it take?</Text>
                <Choices label="How long it takes">
                  {[30, 60, 120, 180, 240, 480].map((m) => (
                    <Choice
                      key={m}
                      label={m === 480 ? 'All day' : m < 60 ? '30 min' : count(m / 60, 'hour')}
                      basis={92}
                      selected={m === minutes}
                      onPress={() => setMinutes(m)}
                    />
                  ))}
                </Choices>
              </>
            )}
          </Section>
          <TextField
            label="Say hello (optional)"
            hint="How you’d do it, what you’ll bring"
            value={message}
            onChange={setMessage}
            lines={3}
            maxLength={500}
            autoCapitalize="sentences"
          />
        </>
      )}
    </FormScreen>
  );
}
