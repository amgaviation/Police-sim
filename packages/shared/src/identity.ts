import { z } from 'zod';
import raw from '../identity.json' with { type: 'json' };

/** identity.json is the only place the app name, slug, bundle ID, scheme, and domain are written. */
export const identity = z
  .object({
    name: z.string().min(1),
    slug: z.string().regex(/^[a-z0-9-]+$/),
    scheme: z.string().regex(/^[a-z][a-z0-9+.-]*$/),
    bundleId: z.string().regex(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/),
    domain: z.string().min(1),
  })
  .parse(raw);
