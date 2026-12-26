import { z } from 'zod';
import { PRICING_TYPES, RISK_TIERS, TRADES } from './catalog.ts';
import { fits } from './facts.ts';

// Checks the catalog's files and what the console saves. Kept apart so the app does not carry the checker.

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
