import { z } from 'zod';
import { fits } from './facts.ts';

/** What a worker needs before taking a service. The database enforces it. */
export const RISK_TIERS = {
  open: 1,
  home: 2,
  licensed: 3,
  gated: 4,
  prohibited: 5,
} as const;

export const PRICING_TYPES = ['fixed', 'hourly', 'per_visit', 'offers'] as const;
export type PricingType = (typeof PRICING_TYPES)[number];

/** License families. Each state's rule for a trade lives in the database, never here. */
export const TRADES = [
  'appliance_gas',
  'appliance_repair',
  'architecture',
  'auto_repair',
  'beauty',
  'boat_operation',
  'childcare',
  'drone',
  'electrical',
  'electronics_repair',
  'fire_safety',
  'food_service',
  'general_contracting',
  'hvac',
  'irrigation',
  'land_survey',
  'liquor_service',
  'locksmith',
  'massage',
  'moving',
  'pest_control',
  'plumbing',
  'pool_contracting',
  'real_estate',
  'roofing',
  'security',
  'septic',
  'tax_accounting',
  'towing',
  'tree_work',
  'upholstery',
  'water_well',
  'welding',
] as const;
export type Trade = (typeof TRADES)[number];

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const phrase = z.string().trim().min(2).max(80);

const base = {
  id: z.string().regex(/^[a-z0-9]+(_[a-z0-9]+)*$/),
  ask: phrase,
  /** What a member may have saved that answers it, such as home.bedrooms. See facts.ts. */
  from: z.string().max(40).optional(),
};
const anyQuestion = z.discriminatedUnion('type', [
  z.strictObject({ ...base, type: z.literal('one'), options: z.array(phrase).min(2).max(8) }),
  z.strictObject({ ...base, type: z.literal('many'), options: z.array(phrase).min(2).max(8) }),
  z.strictObject({ ...base, type: z.literal('number'), unit: z.string().min(1).max(20) }),
  z.strictObject({ ...base, type: z.literal('yes_no') }),
  z.strictObject({ ...base, type: z.literal('text') }),
]);
export type Question = z.infer<typeof anyQuestion>;
export const questionSchema = anyQuestion.refine((q) => q.from === undefined || fits(q), {
  error: 'The saved fact does not fit this question.',
});

export const serviceSchema = z
  .strictObject({
    id,
    name: z.string().trim().min(4).max(48),
    synonyms: z.array(z.string().trim().min(2).max(50)).min(3).max(10),
    tier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    trade: z.enum(TRADES).optional(),
    /** A feature flag the service needs besides its category's. */
    gate: z.enum(['passenger-transport']).optional(),
    pricing: z.array(z.enum(PRICING_TYPES)).min(1),
    questions: z.array(questionSchema).min(2).max(5),
    photos: z.array(phrase).min(1).max(3),
  })
  .refine((s) => s.tier !== RISK_TIERS.licensed || s.trade !== undefined, {
    error: 'A licensed service names its trade.',
  });
export type Service = z.infer<typeof serviceSchema>;

export const categorySchema = z.strictObject({
  id,
  name: z.string().trim().min(4).max(40),
  services: z.array(serviceSchema).min(10),
});
export type Category = z.infer<typeof categorySchema>;

const FILLER = new Set(
  'a an the my your of for and or in on to with up out service services help do get'.split(' '),
);
const stem = (word: string) => word.replace(/(ing|ers|er|es|s)$/, '');
/** The words that carry meaning, stemmed and sorted, so "Clean the gutters" equals "Gutter cleaning". */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !FILLER.has(w))
    .map(stem)
    .sort()
    .join(' ');
}

const repeats = (values: string[]) => values.filter((v, i) => values.indexOf(v) !== i);

/** Every problem that would make the catalog unfit to ship. Empty means valid. */
export function catalogProblems(categories: Category[]): string[] {
  const services = categories.flatMap((c) => c.services);
  const problems: string[] = [];
  const report = (what: string, values: string[]) => {
    for (const v of new Set(values)) problems.push(`${what}: ${v}`);
  };
  if (categories.length < 28) problems.push(`Only ${String(categories.length)} categories.`);
  if (services.length < 600) problems.push(`Only ${String(services.length)} services.`);
  report('Repeated category', repeats(categories.map((c) => c.id)));
  report('Repeated service id', repeats(services.map((s) => s.id)));
  report('Near-duplicate name', repeats(services.map((s) => nameKey(s.name))));
  report(
    'Same intake questions on two services',
    repeats(services.map((s) => JSON.stringify(s.questions))).map((q) =>
      services
        .filter((s) => JSON.stringify(s.questions) === q)
        .map((s) => s.id)
        .join(', '),
    ),
  );
  for (const s of services) {
    report(`${s.id} repeats a synonym`, repeats(s.synonyms.map((w) => w.toLowerCase())));
    report(`${s.id} repeats a question id`, repeats(s.questions.map((q) => q.id)));
    if (s.synonyms.some((w) => w.toLowerCase() === s.name.toLowerCase()))
      problems.push(`${s.id} lists its own name as a synonym`);
  }
  return problems;
}
