import type { Question } from './catalog.ts';

/**
 * What a member can save once about a home, a vehicle, or a pet.
 * A catalog question that names one of these in `from` is answered from it.
 */
interface Fact {
  /** The label on the form for saving it. */
  name: string;
  type: 'one' | 'number' | 'yes_no' | 'text';
  options?: readonly string[];
  unit?: string;
}
export const FACTS = {
  home: {
    bedrooms: { name: 'Bedrooms', type: 'number', unit: 'bedrooms' },
    bathrooms: { name: 'Bathrooms', type: 'number', unit: 'bathrooms' },
    size: { name: 'Size', type: 'number', unit: 'square feet' },
    stories: { name: 'Stories', type: 'one', options: ['One', 'Two', 'Three or more'] },
    lawn: {
      name: 'Lawn',
      type: 'one',
      options: [
        'Small, under 5,000 sq ft',
        'Medium, up to 1/4 acre',
        'Large, up to 1/2 acre',
        'Bigger',
        'Not sure',
      ],
    },
    driveway_cars: { name: 'Cars that fit in the driveway', type: 'number', unit: 'cars' },
    driveway_feet: { name: 'Length of the driveway', type: 'number', unit: 'feet' },
    pets: { name: 'Pets at home', type: 'yes_no' },
  },
  vehicle: {
    model: { name: 'Year, make, and model', type: 'text' },
    body: { name: 'Kind', type: 'one', options: ['Car', 'SUV', 'Pickup', 'Van'] },
    color: { name: 'Color', type: 'text' },
  },
  pet: {
    kind: { name: 'Kind', type: 'one', options: ['Dog', 'Cat', 'Other'] },
    breed: { name: 'Breed or mix', type: 'text' },
    weight: { name: 'Weight', type: 'number', unit: 'pounds' },
    about: { name: 'Anything a helper should know', type: 'text' },
  },
} as const satisfies Record<string, Record<string, Fact>>;
export type Subject = keyof typeof FACTS;
export type Facts = Record<string, string | number | boolean>;
export const factsAbout = (subject: Subject) => Object.entries(FACTS[subject]) as [string, Fact][];

/** The kinds of work that are always about a vehicle or a pet, even when no question says so. */
export const subjectOf = (category: string | null): Exclude<Subject, 'home'> | null =>
  category === 'pets' ? 'pet' : category === 'auto-repair' ? 'vehicle' : null;

export function factFor(from: string): Fact | undefined {
  const [subject = '', key = ''] = from.split('.');
  return (FACTS as Record<string, Record<string, Fact>>)[subject]?.[key];
}
/** True when a saved fact can answer a question as it stands. */
export function fits(question: Question): boolean {
  const fact = question.from ? factFor(question.from) : undefined;
  if (!fact || fact.type !== question.type) return false;
  if (question.type === 'number') return fact.unit === question.unit;
  if (question.type === 'one') return fact.options?.join('|') === question.options.join('|');
  return true;
}

/** The answers a saved home, vehicle, or pet already gives. */
export function answersFrom(subject: Subject, facts: Facts, questions: Question[]): Facts {
  return Object.fromEntries(
    questions.flatMap((q) => {
      const [about, key = ''] = q.from?.split('.') ?? [];
      const known = facts[key];
      return about === subject && known !== undefined && fits(q) ? [[q.id, known]] : [];
    }),
  );
}
