import { space } from '@illdoit/shared';
import { View } from 'react-native';
import type { Weather } from '@/lib/catalog';
import { amountWords, timeWords, type RepeatTerms, type WeatherTerms } from '@/lib/plans';
import type { Day } from '@/lib/time';
import { count } from '@/lib/words';
import { Choice, Choices, Stepper } from '@/ui/controls';
import { DayPicker } from '@/ui/pickers';
import { Section } from '@/ui/surfaces';
import { Text } from '@/ui/text';

const week = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const parts = [
  ['Morning', '08:00', '12:00'],
  ['Afternoon', '12:00', '17:00'],
  ['Evening', '17:00', '21:00'],
  ['Any time', '08:00', '21:00'],
] as const;
const two = (n: number) => String(n).padStart(2, '0');
const half = (steps: number) => `${two(Math.floor(steps / 2))}:${steps % 2 ? '30' : '00'}`;
const steps = (time: string) => {
  const [hour = 9, minute = 0] = time.split(':').map(Number);
  return hour * 2 + (minute >= 30 ? 1 : 0);
};

/** A row with words on the left and a stepper on the right. */
function Dial({ title, ...stepper }: { title: string } & Parameters<typeof Stepper>[0]) {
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
      <Text kind="strong">{title}</Text>
      <Stepper {...stepper} />
    </View>
  );
}

/** Which days, how often, and when. Someone lined up gets an exact time, anyone else a part of the day. */
export function RepeatFields({
  terms,
  exact,
  zone,
  onChange,
}: {
  terms: RepeatTerms;
  exact: boolean;
  zone: string | undefined;
  onChange: (next: Partial<RepeatTerms>) => void;
}) {
  const toggle = (day: number) => {
    const next = terms.weekdays.includes(day)
      ? terms.weekdays.filter((d) => d !== day)
      : [...terms.weekdays, day];
    // There is always at least one.
    if (next.length > 0) onChange({ weekdays: next.sort() });
  };
  return (
    <>
      <Section title="Which days?">
        <Choices many label="Days">
          {[1, 2, 3, 4, 5, 6, 0].map((day) => (
            <Choice
              key={day}
              label={(week[day] ?? '').slice(0, 3)}
              say={week[day] ?? ''}
              basis={72}
              selected={terms.weekdays.includes(day)}
              onPress={() => toggle(day)}
            />
          ))}
        </Choices>
        <Choices label="How often">
          {[1, 2, 4].map((weeks) => (
            <Choice
              key={weeks}
              label={weeks === 1 ? 'Every week' : `Every ${weeks} weeks`}
              basis={130}
              selected={terms.every_weeks === weeks}
              onPress={() => onChange({ every_weeks: weeks })}
            />
          ))}
        </Choices>
      </Section>
      <Section title="Starting">
        <DayPicker
          day={terms.first_day}
          zone={zone}
          onChange={(first_day: Day) => onChange({ first_day, last_day: null })}
        />
      </Section>
      <Section title="What time?">
        {exact ? (
          <Dial
            title="They come at"
            label="arrival time"
            value={steps(terms.from_time)}
            text={timeWords(terms.from_time)}
            min={10}
            max={43}
            step={1}
            onChange={(n) => onChange({ from_time: half(n), to_time: half(n) })}
          />
        ) : (
          <Choices label="Time of day">
            {parts.map(([name, from, to]) => (
              <Choice
                key={name}
                label={name}
                caption={`${timeWords(from)} to ${timeWords(to)}`}
                basis={150}
                selected={terms.from_time === from && terms.to_time === to}
                onPress={() => onChange({ from_time: from, to_time: to })}
              />
            ))}
          </Choices>
        )}
      </Section>
    </>
  );
}

const kinds: Record<
  Weather,
  { name: string; start: number; min: number; max: number; step: number; ask: string }
> = {
  snow: { name: 'Snow', start: 2, min: 1, max: 24, step: 1, ask: 'At least this much falls' },
  rain: { name: 'Rain', start: 1, min: 0.5, max: 10, step: 0.5, ask: 'At least this much falls' },
  wind: { name: 'Wind', start: 40, min: 25, max: 90, step: 5, ask: 'Gusts reach' },
  freeze: { name: 'Freezing', start: 32, min: 0, max: 36, step: 1, ask: 'It drops to' },
};
export const firstWeather = (weather: Weather): WeatherTerms => ({
  kind: 'weather',
  weather,
  amount: kinds[weather].start,
  monthly_limit: 4,
  finish_hours: 8,
});

/** What has to happen, how soon after, and how many times a month at most. */
export function WeatherFields({
  terms,
  options,
  onChange,
}: {
  terms: WeatherTerms;
  options: Weather[];
  onChange: (next: Partial<WeatherTerms>) => void;
}) {
  const kind = kinds[terms.weather];
  const cold = terms.weather === 'freeze';
  return (
    <>
      <Section title="What sets it off?">
        {options.length > 1 ? (
          <Choices label="Weather">
            {options.map((option) => (
              <Choice
                key={option}
                label={kinds[option].name}
                basis={92}
                selected={option === terms.weather}
                onPress={() => onChange({ weather: option, amount: kinds[option].start })}
              />
            ))}
          </Choices>
        ) : null}
        <Dial
          title={kind.ask}
          label="amount"
          value={terms.amount}
          text={
            terms.weather === 'snow' || terms.weather === 'rain'
              ? count(terms.amount, 'inch', 'inches')
              : terms.weather === 'wind'
                ? `${terms.amount} mph`
                : `${terms.amount}°F`
          }
          min={kind.min}
          max={kind.max}
          step={kind.step}
          onChange={(amount) => onChange({ amount })}
        />
        <Text kind="detail" color="muted">
          We go by the National Weather Service’s forecast for the middle of your ZIP code. It’s an
          estimate, so your own yard can get more or less.
        </Text>
      </Section>
      <Section title={cold ? 'How long before?' : 'How soon after?'}>
        <Choices label={cold ? 'Hours before it gets cold' : 'Hours after it stops'}>
          {[4, 8, 12, 24].map((hours) => (
            <Choice
              key={hours}
              label={`${hours} hours`}
              basis={92}
              selected={terms.finish_hours === hours}
              onPress={() => onChange({ finish_hours: hours })}
            />
          ))}
        </Choices>
        <Text kind="detail" color="muted">
          {cold
            ? `Someone comes in the ${terms.finish_hours} hours before it reaches that.`
            : `Someone comes within ${terms.finish_hours} hours after it stops.`}
        </Text>
      </Section>
      <Section title="How often at most?">
        <Dial
          title="Visits a month"
          label="visits a month"
          value={terms.monthly_limit}
          text={String(terms.monthly_limit)}
          min={1}
          max={15}
          step={1}
          onChange={(monthly_limit) => onChange({ monthly_limit })}
        />
      </Section>
    </>
  );
}

/** What the member is agreeing to, in one paragraph, with the most it can cost. */
export function PlanPromise({
  terms,
  total,
  who,
  firstCome,
  backup,
  zip,
  skipHours,
}: {
  terms: RepeatTerms | WeatherTerms;
  total: string;
  who: string | null;
  /** Without a regular person: the first who says yes is booked, or the customer picks from offers. */
  firstCome: boolean;
  backup: boolean;
  zip: string;
  skipHours: number;
}) {
  const person = who ?? 'someone nearby';
  const booked = who !== null || firstCome;
  const said = [
    terms.kind === 'repeat'
      ? `Your card is charged after each visit, never ahead for all of them.`
      : `When the forecast for ${zip} reaches ${amountWords[terms.weather](terms.amount)}, ${booked ? `we book ${person} without asking you first` : 'we post the job, and nobody is booked until you pick them'}. At most ${count(terms.monthly_limit, 'visit')} a month, and one storm is one visit. If the forecast drops well below that, we call it off.`,
    booked
      ? `Each visit is ${total}. We tell you every time, and for ${count(skipHours, 'hour')} after it’s booked you can cancel free.`
      : `You ask for ${total} a visit. People can offer another price, and you pay the one you pick.`,
    who
      ? backup
        ? `If ${who} can’t make one, people nearby can take it at the same price.`
        : `If ${who} can’t make one, we skip it and tell you.`
      : null,
    'You can pause or end it any time.',
  ];
  return <Text>{said.filter(Boolean).join(' ')}</Text>;
}
