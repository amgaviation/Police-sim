import { ask, rows } from './ask';
import { backend } from './backend';
import type { Weather } from './catalog';
import { people, type Answers, type Person } from './jobs';
import { useLoad } from './load';
import { at, clock, monthDay } from './time';
import { count, workDays } from './words';

export interface RepeatTerms {
  kind: 'repeat';
  every_weeks: number;
  /** 0 is Sunday. */
  weekdays: number[];
  first_day: string;
  last_day: string | null;
  /** On the clock at the address, such as 09:00:00. The same twice means an exact time. */
  from_time: string;
  to_time: string;
}
export interface WeatherTerms {
  kind: 'weather';
  weather: Weather;
  amount: number;
  monthly_limit: number;
  finish_hours: number;
}
export type Terms = RepeatTerms | WeatherTerms;

interface Shared {
  id: string;
  state: 'asked' | 'on' | 'paused' | 'ended';
  title: string;
  service_id: string;
  details: string;
  answers: Answers;
  pricing: string;
  price_cents: number;
  hours: number | null;
  time_zone: string;
}
/** A plan as the customer who made it sees it. */
export type Plan = Shared &
  Terms & {
    fee_cents: number;
    address_id: string;
    zip: string;
    first_come: boolean;
    backup: boolean;
    worker_id: string | null;
    asked_id: string | null;
    paused_for:
      | 'customer'
      | 'declined'
      | 'card'
      | 'account'
      | 'terms'
      | 'place'
      | 'price'
      | 'service'
      | 'other'
      | null;
  };
/** The same for a worker, without the address. */
export type WorkPlan = Shared &
  Terms & {
    /** They agreed. False while they are only asked. */
    mine: boolean;
    minutes: number;
    city: string;
    miles: number;
    customer_id: string;
    customer_name: string;
    customer_stars: number | null;
    customer_reviews: number;
  };

export interface Plans {
  /** People doing things for this member. */
  hired: Plan[];
  /** What this member does for others, or is asked to. */
  work: WorkPlan[];
  people: Record<string, Person>;
}
export const usePlans = (me: string | null) =>
  useLoad<Plans>(me && `plans:${me}`, async () => {
    const [hired, work] = await Promise.all([
      rows(
        backend
          .from('plans')
          .select(
            'id, state, title, service_id, details, answers, address_id, zip, time_zone, pricing, price_cents, hours, fee_cents, first_come, backup, worker_id, asked_id, kind, every_weeks, weekdays, first_day, last_day, from_time, to_time, weather, amount, monthly_limit, finish_hours, paused_for',
          )
          .neq('state', 'ended')
          .order('created_at', { ascending: false }),
      ),
      ask('work_plans'),
    ]);
    const mine = hired as unknown as Plan[];
    return {
      hired: mine,
      work: work as unknown as WorkPlan[],
      people: await people(mine.flatMap((p) => [p.worker_id, p.asked_id])),
    };
  });

/** 09:00:00 as 9 AM. */
export const timeWords = (time: string) => {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return clock(at('2026-01-01', hour, minute));
};
const each = (weeks: number) => (weeks === 1 ? 'Every week' : `Every ${weeks} weeks`);

export const amountWords: Record<Weather, (n: number) => string> = {
  snow: (n) => `${count(n, 'inch', 'inches')} of snow`,
  rain: (n) => `${count(n, 'inch', 'inches')} of rain`,
  wind: (n) => `${n} mph wind`,
  freeze: (n) => `${n}°F`,
};
/** When it happens: Every week on Tue, at 9 AM, or When 2 inches of snow or more fall. */
export function whenWords(terms: Terms): string {
  if (terms.kind === 'weather') {
    const much = amountWords[terms.weather](terms.amount);
    return terms.weather === 'freeze' ? `Before it drops to ${much}` : `After ${much} or more`;
  }
  const { from_time: from, to_time: to } = terms;
  const days = workDays(terms.weekdays);
  const often =
    terms.weekdays.length < 7
      ? null
      : terms.every_weeks === 1
        ? 'Every day'
        : `Every day, ${terms.every_weeks === 2 ? 'every other week' : `one week in ${terms.every_weeks}`}`;
  const time =
    from === to ? `at ${timeWords(from)}` : `between ${timeWords(from)} and ${timeWords(to)}`;
  const until = terms.last_day ? `, until ${monthDay(at(terms.last_day, 12))}` : '';
  return `${often ?? `${each(terms.every_weeks)} on ${days}`}, ${time}${until}`;
}
