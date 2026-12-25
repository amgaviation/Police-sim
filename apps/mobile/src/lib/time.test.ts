import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { addDays, at, clock, daysBetween, dayWords, lengthWords, windowWords } from './time';

beforeAll(() => {
  vi.useFakeTimers({ now: new Date(2027, 2, 13, 10, 0) });
});
afterAll(() => vi.useRealTimers());

it('moves by calendar days across a clock change', () => {
  // US clocks go forward on March 14, 2027.
  expect(addDays('2027-03-13', 2)).toBe('2027-03-15');
  expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2);
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
});
it('names close days and dates the rest', () => {
  expect(dayWords(at('2027-03-13', 0))).toBe('Today');
  expect(dayWords(at('2027-03-14', 23))).toBe('Tomorrow');
  expect(dayWords(at('2027-03-12', 1))).toBe('Yesterday');
  expect(dayWords(at('2027-03-20', 9))).toBe('Sat, Mar 20');
});
it('writes times without empty minutes', () => {
  expect(clock(at('2027-03-13', 9))).toMatch(/^9\sAM$/);
  expect(clock(at('2027-03-13', 13, 30))).toMatch(/^1:30\sPM$/);
});
it('writes an arrival window, or one moment when both ends match', () => {
  const nine = at('2027-03-13', 9).toISOString();
  expect(windowWords(nine, at('2027-03-13', 12).toISOString())).toMatch(/^Today, 9\sAM to 12\sPM$/);
  expect(windowWords(nine, nine)).toMatch(/^Today at 9\sAM$/);
});
it('writes lengths', () => {
  expect([30, 60, 90, 240].map(lengthWords)).toEqual(['30 min', '1 hour', '1.5 hours', '4 hours']);
});
