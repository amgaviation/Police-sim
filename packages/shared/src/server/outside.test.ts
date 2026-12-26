import { describe, expect, it, vi } from 'vitest';
import { resolveServerConfig } from './config.ts';
import type { FakeStore } from './payments/fake.ts';
import { places } from './places.ts';
import { pusher } from './push.ts';
import { hoursIn, readGrid, weather } from './weather.ts';

const env = {
  APP_ENV: 'preview',
  PROVIDER_PUSH: 'expo',
  PROVIDER_WEATHER: 'nws',
  PROVIDER_MAPS: 'census',
  EXPO_ACCESS_TOKEN: 'word',
  NWS_USER_AGENT: '(example.com, hello@example.com)',
};
const { providers } = resolveServerConfig(env);
const store: FakeStore = { put: () => Promise.resolve(), list: () => Promise.resolve([]) };
const answer = (...bodies: unknown[]) =>
  vi.fn<typeof fetch>(() => Promise.resolve(Response.json(bodies.shift() ?? {})));

describe('forecast', () => {
  const from = Date.parse('2026-12-27T00:00:00Z');
  it('reads stretches of hours, days included', () => {
    expect(hoursIn('2026-12-27T06:00:00+00:00/PT2H')).toEqual([from + 6 * 36e5, from + 7 * 36e5]);
    expect(hoursIn('2026-12-27T06:00:00+00:00/P1DT2H')).toHaveLength(26);
    expect(hoursIn('nonsense')).toEqual([]);
  });
  it('turns metric totals into inches for each hour', () => {
    const hours = readGrid(
      {
        snowfallAmount: {
          uom: 'wmoUnit:mm',
          values: [
            { validTime: '2026-12-27T06:00:00+00:00/PT6H', value: 76.2 },
            { validTime: '2026-12-27T12:00:00+00:00/PT6H', value: null },
          ],
        },
        temperature: {
          uom: 'wmoUnit:degC',
          values: [{ validTime: '2026-12-27T06:00:00+00:00/PT1H', value: -10 }],
        },
        windGust: {
          uom: 'wmoUnit:km_h-1',
          values: [{ validTime: '2026-12-27T06:00:00+00:00/PT1H', value: 64.374 }],
        },
      },
      from,
    );
    const snow = hours.filter((h) => h.weather === 'snow');
    expect(snow).toHaveLength(6);
    expect(snow.reduce((sum, h) => sum + h.value, 0)).toBeCloseTo(3);
    expect(hours.find((h) => h.weather === 'freeze')?.value).toBe(14);
    expect(hours.find((h) => h.weather === 'wind')?.value).toBe(40);
  });
  it('does not count falling snow as rain, or guess at a new unit', () => {
    const at = { validTime: '2026-12-27T06:00:00+00:00/PT1H', value: 5 };
    expect(
      readGrid(
        {
          snowfallAmount: { uom: 'wmoUnit:mm', values: [at] },
          quantitativePrecipitation: { uom: 'wmoUnit:mm', values: [at] },
        },
        from,
      ).map((h) => h.weather),
    ).toEqual(['snow']);
    expect(() => readGrid({ snowfallAmount: { uom: 'wmoUnit:m', values: [at] } }, from)).toThrow(
      'wmoUnit:m',
    );
  });
  it('looks up the forecast square once, and says who is asking', async () => {
    const grid = 'https://api.weather.gov/gridpoints/DTX/65,48';
    const ask = answer(
      { properties: { forecastGridData: grid } },
      { properties: { updateTime: '2026-12-25T09:13:02+00:00' } },
      { properties: { updateTime: '2026-12-25T10:13:02+00:00' } },
    );
    const sky = weather(providers, env, store, ask);
    const spot = { zip: '48220', lat: 42.46, lon: -83.13 };
    expect(await sky.read({ ...spot, grid: null })).toMatchObject({ grid, hours: [] });
    await sky.read({ ...spot, grid });
    expect(ask.mock.calls.map(([url]) => url)).toEqual([
      'https://api.weather.gov/points/42.46,-83.13',
      grid,
      grid,
    ]);
    expect(ask.mock.calls[0]?.[1]?.headers).toMatchObject({ 'user-agent': env.NWS_USER_AGENT });
  });
});

describe('notifications', () => {
  const push = {
    id: 1,
    recipient: 'ExponentPushToken[a]',
    subject: 'Mow a lawn',
    body: 'Ben is on the way.',
    link: '/job/1',
    replaces: 'job:1',
  };
  it('sends a batch, and tells a removed app from a problem', async () => {
    const ask = answer({
      data: [
        { status: 'ok', id: 'ticket' },
        { status: 'error', details: { error: 'DeviceNotRegistered' } },
        { status: 'error', details: { error: 'MessageTooBig' } },
      ],
    });
    expect(await pusher(providers, env, ask).send([push, push, push])).toEqual([
      { ticket: 'ticket' },
      { gone: true },
      { problem: 'MessageTooBig' },
    ]);
    const sent = JSON.parse(ask.mock.calls[0]?.[1]?.body as string) as unknown[];
    expect(sent[0]).toMatchObject({ to: push.recipient, data: { url: '/job/1' }, tag: 'job:1' });
  });
  it('learns later which phones are gone', async () => {
    const ask = answer({
      data: {
        a: { status: 'ok' },
        b: { status: 'error', details: { error: 'DeviceNotRegistered' } },
      },
    });
    expect(await pusher(providers, env, ask).receipts(['a', 'b', 'c'])).toEqual({
      arrived: ['a'],
      gone: ['b'],
      problems: [],
    });
  });
});

describe('addresses', () => {
  const street = { line1: '4600 Silver Hill Rd', city: 'Washington', state: 'DC', zip: '20233' };
  const match = { coordinates: { x: -76.9, y: 38.8 }, addressComponents: { zip: '20233' } };
  it('finds the door, and only in the right ZIP code', async () => {
    const found = answer({ result: { addressMatches: [match] } });
    expect(await places(providers, store, found).find(street)).toEqual({ lat: 38.8, lon: -76.9 });
    const other = { ...match, addressComponents: { zip: '20001' } };
    const wrong = answer({ result: { addressMatches: [other] } });
    expect(await places(providers, store, wrong).find(street)).toBeNull();
    expect(await places(providers, store, answer({})).find(street)).toBeNull();
  });
});
