import { describe, expect, it } from 'vitest';
import { questionSchema } from './catalog-schema.ts';
import { answersFrom, FACTS } from './facts.ts';
import { readCatalog } from './node/catalog.ts';

const services = readCatalog().flatMap((c) => c.services);
const find = (id: string) => services.find((s) => s.id === id)?.questions ?? [];

describe('saved facts', () => {
  it('each answer at least one question, apart from notes', () => {
    const used = new Set(services.flatMap((s) => s.questions.map((q) => q.from)));
    const all = Object.entries(FACTS).flatMap(([about, keys]) =>
      Object.keys(keys).map((key) => `${about}.${key}`),
    );
    expect(all.filter((name) => !used.has(name))).toEqual(['pet.about']);
  });
  it('answer the questions of a job', () => {
    expect(answersFrom('home', { bedrooms: 3, bathrooms: 2 }, find('clean-home'))).toEqual({
      bedrooms: 3,
      bathrooms: 2,
    });
    expect(answersFrom('pet', { weight: 40 }, find('clean-home'))).toEqual({});
  });
  it('cannot be tied to a question they do not fit', () => {
    const question = { id: 'a', ask: 'How many?', type: 'number', unit: 'dogs' };
    expect(questionSchema.safeParse(question).success).toBe(true);
    expect(questionSchema.safeParse({ ...question, from: 'home.bedrooms' }).success).toBe(false);
  });
});
