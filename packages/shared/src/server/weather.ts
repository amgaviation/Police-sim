import type { ProviderConfig } from '../providers.ts';
import { needed } from './config.ts';
import type { FakeStore } from './payments/fake.ts';

export type WeatherKind = 'snow' | 'rain' | 'wind' | 'freeze';
export interface Hour {
  weather: WeatherKind;
  /** The start of the hour. */
  hour: string;
  /** Inches in that hour, miles an hour, or degrees Fahrenheit. */
  value: number;
}
export interface Forecast {
  /** Where the forecast for this spot lives, to skip looking it up next time. */
  grid: string;
  issued: string;
  hours: Hour[];
}
export interface Weather {
  fake: boolean;
  /** For the middle of a ZIP code. */
  read(spot: { zip: string; lat: number; lon: number; grid: string | null }): Promise<Forecast>;
}
type Env = Readonly<Record<string, string | undefined>>;

const HOUR = 3_600_000;
/** 2026-12-27T06:00:00+00:00/PT6H, or P1DT6H for a day and more. */
export function hoursIn(validTime: string): number[] {
  const [from = '', length = ''] = validTime.split('/');
  const [, days, hours] = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:\d+M)?)?$/.exec(length) ?? [];
  const count = Number(days ?? 0) * 24 + Number(hours ?? 0);
  const start = Math.floor(Date.parse(from) / HOUR) * HOUR;
  if (Number.isNaN(start) || count === 0) return [];
  return Array.from({ length: count }, (_, i) => start + i * HOUR);
}

interface Layer {
  uom?: string;
  values?: { validTime: string; value: number | null }[];
}
/** The service's own name for each, the unit it promises, and how to turn it into ours. Totals are spread over their hours. */
const layers: Record<WeatherKind, [string, string, boolean, (value: number) => number]> = {
  snow: ['snowfallAmount', 'wmoUnit:mm', true, (mm) => mm / 25.4],
  rain: ['quantitativePrecipitation', 'wmoUnit:mm', true, (mm) => mm / 25.4],
  wind: ['windGust', 'wmoUnit:km_h-1', false, (kmh) => kmh / 1.609344],
  freeze: ['temperature', 'wmoUnit:degC', false, (c) => (c * 9) / 5 + 32],
};

/** Reads a gridpoint answer. Only the next three days matter. */
export function readGrid(properties: Record<string, unknown>, now = Date.now()): Hour[] {
  const known = (Object.keys(layers) as WeatherKind[]).flatMap((weather) => {
    const [name, unit, total, convert] = layers[weather];
    const layer = properties[name] as Layer | undefined;
    // A unit we don't expect would turn a dusting into a blizzard.
    if (layer?.values?.length && layer.uom !== unit) throw new Error(`${name} is in ${layer.uom}`);
    return (layer?.values ?? []).flatMap(({ validTime, value }) => {
      if (value === null) return [];
      const hours = hoursIn(validTime);
      const each = convert(value) / (total ? hours.length : 1);
      return hours
        .filter((hour) => hour < now + 72 * HOUR)
        .map((hour) => ({
          weather,
          hour: new Date(hour).toISOString(),
          value: Math.round(each * 1000) / 1000,
        }));
    });
  });
  // Water in the rain layer that falls as snow is not rain.
  const snowing = new Set(
    known.filter((h) => h.weather === 'snow' && h.value > 0).map((h) => h.hour),
  );
  return known.filter((h) => h.weather !== 'rain' || !snowing.has(h.hour));
}

// https://www.weather.gov/documentation/services-web-api
function nationalWeatherService(env: Env, ask: typeof fetch): Weather {
  // They ask each application to say who it is and how to reach its owner.
  const headers = { 'user-agent': needed(env, 'NWS_USER_AGENT'), accept: 'application/geo+json' };
  const read = async (url: string) => {
    const response = await ask(url, { headers, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`The weather service answered ${response.status}`);
    return ((await response.json()) as { properties: Record<string, unknown> }).properties;
  };
  return {
    fake: false,
    async read({ lat, lon, grid }) {
      const url =
        grid ??
        String((await read(`https://api.weather.gov/points/${lat},${lon}`))['forecastGridData']);
      if (!url.startsWith('https://api.weather.gov/gridpoints/')) {
        throw new Error('The weather service gave no forecast for this place');
      }
      const properties = await read(url);
      const issued = properties['updateTime'];
      if (typeof issued !== 'string' || Number.isNaN(Date.parse(issued)))
        throw new Error('The forecast has no date');
      return { grid: url, issued, hours: readGrid(properties) };
    },
  };
}

export const weather = (
  providers: ProviderConfig,
  env: Env,
  store: FakeStore,
  ask: typeof fetch = fetch,
): Weather =>
  providers.weather === 'nws'
    ? nationalWeatherService(env, ask)
    : {
        fake: true,
        // Calm everywhere, unless a test or the demo said otherwise beforehand.
        async read({ zip }) {
          const [found] = await store.list('weather', `weather_${zip}`);
          return {
            grid: 'fake',
            issued: (found?.['issued'] as string | undefined) ?? new Date().toISOString(),
            hours: (found?.['hours'] as Hour[] | undefined) ?? [],
          };
        },
      };
