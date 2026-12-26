import { describe, expect, it } from 'vitest';
import { answered, goingRate, listed, priceWords, rateWords, usd, workDays } from './words';

describe('money in words', () => {
  it('shows cents only when there are some', () => {
    expect(usd(4500)).toBe('$45');
    expect(usd(4550)).toBe('$45.50');
    expect(usd(120000)).toBe('$1,200');
  });
  it('says what a rate is for', () => {
    expect(rateWords('hourly', 3000)).toBe('$30 an hour');
    expect(rateWords('per_visit', 2200)).toBe('$22 a visit');
    expect(rateWords('offers', null)).toBe('Makes offers');
  });
  it('says how many hours a price covers', () => {
    expect(priceWords(6000, 2)).toBe('$60 for 2 hours');
    expect(priceWords(3000, 1)).toBe('$30 for 1 hour');
    expect(priceWords(null, null)).toBe('Open to offers');
  });
});

describe('goingRate', () => {
  const at = (rate_cents: number | null, pricing = 'fixed') => ({ pricing, rate_cents });
  it('needs two people charging the same way', () => {
    expect(goingRate([at(4000), at(9000, 'hourly')], 'fixed')).toBeNull();
    expect(goingRate([at(4000), at(null)], 'fixed')).toBeNull();
  });
  it('gives the range and the middle, whatever the order', () => {
    expect(goingRate([at(5000), at(4000), at(10000)], 'fixed')).toEqual({
      low: 4000,
      middle: 5000,
      high: 10000,
    });
  });
});

it('joins lists the way people write them', () => {
  expect(listed(['a'])).toBe('a');
  expect(listed(['a', 'b'])).toBe('a or b');
  expect(listed(['a', 'b', 'c'])).toBe('a, b, or c');
});

it('shortens the working week', () => {
  expect(workDays([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
  expect(workDays([5, 4, 3, 2, 1, 1])).toBe('Monday to Friday');
  expect(workDays([0, 6, 2])).toBe('Tue, Sat, Sun');
});

it('puts answers next to their questions and skips blanks', () => {
  const questions = [
    { id: 'parts', ask: 'Which parts?', type: 'many', options: ['Front', 'Back'] },
    { id: 'dog', ask: 'Is there a dog?', type: 'yesno' },
    { id: 'tall', ask: 'How tall?', type: 'number', unit: 'inches' },
    { id: 'none', ask: 'Unanswered?', type: 'text' },
  ] as Parameters<typeof answered>[0];
  expect(answered(questions, { parts: ['Front', 'Back'], dog: false, tall: 6 })).toEqual([
    { ask: 'Which parts?', said: 'Front, Back' },
    { ask: 'Is there a dog?', said: 'No' },
    { ask: 'How tall?', said: '6 inches' },
  ]);
});
