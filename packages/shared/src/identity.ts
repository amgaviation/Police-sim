import raw from '../identity.json' with { type: 'json' };

/** identity.json is the only place the app name, slug, bundle ID, scheme, and domain are written. A test checks its shape. */
export const identity: Readonly<
  Record<'name' | 'slug' | 'scheme' | 'bundleId' | 'domain', string>
> = raw;
