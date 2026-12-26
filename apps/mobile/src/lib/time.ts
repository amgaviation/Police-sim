/** A calendar day, such as 2026-12-31. Which day it is depends on whose clock you ask. */
export type Day = string;
const two = (n: number) => String(n).padStart(2, '0');

// Every function here reads the phone's clock unless it is given a zone. A job's times are read at the job's address.
const formats = new Map<string, Intl.DateTimeFormat>();
function format(options: Intl.DateTimeFormatOptions, zone: string | undefined) {
  const key = `${zone ?? ''}${JSON.stringify(options)}`;
  let made = formats.get(key);
  if (!made) {
    made = new Intl.DateTimeFormat('en-US', zone ? { ...options, timeZone: zone } : options);
    formats.set(key, made);
  }
  return made;
}

/** What the clock in a zone shows, as if it were UTC. */
function wall(date: Date, zone: string): number {
  const parts = format(
    {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hourCycle: 'h23',
    },
    zone,
  ).formatToParts(date);
  const of = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return Date.UTC(of('year'), of('month') - 1, of('day'), of('hour') % 24, of('minute'));
}

export function dayOf(date: Date, zone?: string): Day {
  if (zone) return new Date(wall(date, zone)).toISOString().slice(0, 10);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
/** The hour and minute a clock there shows. */
export function clock24(date: Date, zone: string): [number, number] {
  const shown = new Date(wall(date, zone));
  return [shown.getUTCHours(), shown.getUTCMinutes()];
}
/** The moment a clock shows this hour on this day. */
export function at(day: Day, hour: number, minute = 0, zone?: string): Date {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  if (!zone) return new Date(y, m - 1, d, hour, minute);
  const wanted = Date.UTC(y, m - 1, d, hour, minute);
  // The second pass matters only within hours of a clock change.
  let guess = wanted - (wall(new Date(wanted), zone) - wanted);
  guess -= wall(new Date(guess), zone) - wanted;
  return new Date(guess);
}
export function addDays(day: Day, days: number): Day {
  const date = at(day, 12);
  date.setDate(date.getDate() + days);
  return dayOf(date);
}
export const daysBetween = (from: Day, to: Day) =>
  Math.round((at(to, 12).getTime() - at(from, 12).getTime()) / 86_400_000);
/** True when a clock there shows a different time than this phone. */
export const elsewhere = (zone: string, when = new Date()) =>
  wall(when, zone) !==
  Date.UTC(when.getFullYear(), when.getMonth(), when.getDate(), when.getHours(), when.getMinutes());

const written = (options: Intl.DateTimeFormatOptions) => (when: Date | string, zone?: string) =>
  format(options, zone).format(typeof when === 'string' ? new Date(when) : when);
export const weekday = written({ weekday: 'short' });
export const monthDay = written({ month: 'short', day: 'numeric' });
const longDay = written({ weekday: 'long', month: 'long', day: 'numeric' });
export const fullDay = written({ month: 'short', day: 'numeric', year: 'numeric' });
export const monthYear = written({ month: 'long', year: 'numeric' });
const clockFull = written({ hour: 'numeric', minute: '2-digit' });
/** 9 AM, or 9:30 AM. */
export const clock = (when: Date | string, zone?: string) =>
  clockFull(when, zone).replace(':00', '');

/** Today, Tomorrow, or Sat, Jan 3. */
export function dayWords(when: Date | string, zone?: string): string {
  const date = new Date(when);
  const away = daysBetween(dayOf(new Date(), zone), dayOf(date, zone));
  if (away === 0) return 'Today';
  if (away === 1) return 'Tomorrow';
  if (away === -1) return 'Yesterday';
  return `${weekday(date, zone)}, ${monthDay(date, zone)}`;
}
export const spokenDay = (day: Day) => longDay(at(day, 12));
export const moment = (when: Date | string, zone?: string) =>
  `${dayWords(when, zone)} at ${clock(when, zone)}`;
/** An arrival window: Today, 8 AM to 12 PM. */
export function windowWords(from: string, to: string, zone?: string): string {
  if (from === to) return moment(from, zone);
  if (dayOf(new Date(from), zone) === dayOf(new Date(to), zone))
    return `${dayWords(from, zone)}, ${clock(from, zone)} to ${clock(to, zone)}`;
  return `${moment(from, zone)} to ${moment(to, zone)}`;
}
export function lengthWords(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes >= 2880) return `${Math.round(minutes / 1440)} days`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return hours === 1 ? '1 hour' : `${hours} hours`;
}
