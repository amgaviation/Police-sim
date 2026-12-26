import { readdirSync, readFileSync } from 'node:fs';
import { categorySchema, type Category } from '../catalog-schema.ts';

const folder = new URL('../../catalog/', import.meta.url);

/** The catalog as written in packages/shared/catalog, one file per category. */
export function readCatalog(): Category[] {
  return readdirSync(folder)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const parsed = categorySchema.safeParse(JSON.parse(readFileSync(new URL(f, folder), 'utf8')));
      if (!parsed.success) throw new Error(`${f}: ${parsed.error.message}`);
      return parsed.data;
    });
}
