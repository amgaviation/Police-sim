import type { ProviderConfig } from '../providers.ts';
import type { FakeStore } from './payments/fake.ts';

export interface Street {
  line1: string;
  city: string;
  state: string;
  zip: string;
}
export interface Point {
  lat: number;
  lon: number;
}
export interface Places {
  fake: boolean;
  /** Null when nobody knows the address. */
  find(street: Street): Promise<Point | null>;
}

interface Match {
  coordinates?: { x?: number; y?: number };
  addressComponents?: { zip?: string };
}

/**
 * The US Census Bureau's own geocoder: free, no key, and no limit on keeping what it says.
 * The point is worked out along the street's number range, so it can be a few houses off.
 * https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html
 */
function census(ask: typeof fetch): Places {
  return {
    fake: false,
    async find({ line1, city, state, zip }) {
      const asked = new URLSearchParams({
        street: line1,
        city,
        state,
        zip,
        benchmark: 'Public_AR_Current',
        format: 'json',
      });
      const response = await ask(
        `https://geocoding.geo.census.gov/geocoder/locations/address?${asked.toString()}`,
        { signal: AbortSignal.timeout(15_000) },
      );
      if (!response.ok) throw new Error(`The address lookup answered ${response.status}`);
      const { result } = (await response.json()) as { result?: { addressMatches?: Match[] } };
      const match = result?.addressMatches?.find((m) => m.addressComponents?.zip === zip);
      const { x, y } = match?.coordinates ?? {};
      return typeof x === 'number' && typeof y === 'number' ? { lat: y, lon: x } : null;
    },
  };
}

export const places = (
  providers: ProviderConfig,
  store: FakeStore,
  ask: typeof fetch = fetch,
): Places =>
  providers.maps === 'census'
    ? census(ask)
    : {
        fake: true,
        async find({ zip }) {
          const [found] = await store.list('place', `place_${zip}`);
          return (found as unknown as Point | undefined) ?? { lat: 42.4606, lon: -83.1346 };
        },
      };
