/** A calendar day on this phone's clock, such as 2026-12-31. */
export type Day = string;
const two = (n: number) => String(n).padStart(2, '0');

export const dayOf = (date: Date): Day =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
export function at(day: Day, hour: number, minute = 0): Date {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute);
}
export function addDays(day: Day, days: number): Day {
  const date = at(day, 12);
  date.setDate(date.getDate() + days);
  return dayOf(date);
}
export const daysBetween = (from: Day, to: Day) =>
  Math.round((at(to, 12).getTime() - at(from, 12).getTime()) / 86_400_000);

const written = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-US', options);
  return (when: Date | string) => format.format(typeof when === 'string' ? new Date(when) : when);
};
export const weekday = written({ weekday: 'short' });
export const monthDay = written({ month: 'short', day: 'numeric' });
const longDay = written({ weekday: 'long', month: 'long', day: 'numeric' });
const clockFull = written({ hour: 'numeric', minute: '2-digit' });
/** 9 AM, or 9:30 AM. */
export const clock = (when: Date | string) => clockFull(when).replace(':00', '');

/** Today, Tomorrow, or Sat, Jan 3. */
export function dayWords(when: Date | string): string {
  const date = new Date(when);
  const away = daysBetween(dayOf(new Date()), dayOf(date));
  if (away === 0) return 'Today';
  if (away === 1) return 'Tomorrow';
  if (away === -1) return 'Yesterday';
  return `${weekday(date)}, ${monthDay(date)}`;
}
export const spokenDay = (day: Day) => longDay(at(day, 12));
export const moment = (when: Date | string) => `${dayWords(when)} at ${clock(when)}`;
/** An arrival window: Today, 8 AM to 12 PM. */
export function windowWords(from: string, to: string): string {
  if (from === to) return moment(from);
  if (dayOf(new Date(from)) === dayOf(new Date(to)))
    return `${dayWords(from)}, ${clock(from)} to ${clock(to)}`;
  return `${moment(from)} to ${moment(to)}`;
}
export function lengthWords(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return hours === 1 ? '1 hour' : `${hours} hours`;
}
