import 'server-only';
import { cache } from 'react';
import { guest } from './backend';

/** The settings anyone may read, so a page never states a fee we no longer charge. */
export const settings = cache(async () => {
  const { data, error } = await guest().from('settings').select('key, value');
  if (error) throw new Error(`settings: ${error.code}`);
  const all = new Map(data.map((s) => [s.key, s.value]));
  return {
    number: (key: string) => {
      const value = all.get(key);
      if (typeof value !== 'number') throw new Error(`No setting ${key}`);
      return value;
    },
    text: (key: string) => {
      const value = all.get(key);
      if (typeof value !== 'string') throw new Error(`No setting ${key}`);
      return value;
    },
  };
});
