import type { Facts, Subject } from '@illdoit/shared';
import { rows } from './ask';
import { backend } from './backend';
import { useLoad } from './load';

/** A vehicle or a pet someone saved. */
export interface Thing {
  id: string;
  kind: Exclude<Subject, 'home'>;
  name: string;
  facts: Facts;
}
export const useThings = (me: string | null) =>
  useLoad<Thing[]>(
    me && `things:${me}`,
    async () =>
      (await rows(
        backend.from('saved_things').select('id, kind, name, facts').order('added_at'),
      )) as unknown as Thing[],
  );

/** Rex: Beagle, 40 pounds. Shy with men. */
export function thingWords({ name, facts }: Thing): string {
  const { model, color, kind, breed, weight, about } = facts;
  const what = [model, color, breed ?? kind, weight === undefined ? null : `${weight} pounds`]
    .filter((part) => part !== undefined && part !== null && part !== '')
    .join(', ');
  return [what ? `${name}: ${what}.` : `${name}.`, about ? String(about) : null]
    .filter(Boolean)
    .join(' ');
}
