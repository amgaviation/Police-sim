/** Money is always a whole number of US cents. Rates are basis points: 1500 = 15%. */
export type Cents = number & { readonly __unit: 'cents' };

export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value)) throw new RangeError('Cents must be a safe whole number.');
  return value as Cents;
}

export interface PriceBreakdown {
  /** What the worker's job costs before any fee. */
  jobCents: Cents;
  customerFeeCents: Cents;
  /** The full amount shown to, and charged to, the customer. */
  totalCents: Cents;
  commissionCents: Cents;
  workerCents: Cents;
}

export function applyRate(amount: Cents, basisPoints: number): Cents {
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) {
    throw new RangeError('A rate must be a whole number of basis points from 0 to 10000.');
  }
  if (amount < 0) throw new RangeError('Rates apply only to amounts of zero or more.');
  // BigInt avoids losing precision; adding half the divisor rounds half up.
  return cents(Number((BigInt(amount) * BigInt(basisPoints) + 5_000n) / 10_000n));
}

/** Commission and customer fee are inputs because both are database settings. */
export function priceJob(
  jobCents: Cents,
  rates: { commissionBps: number; customerFeeCents: Cents },
): PriceBreakdown {
  if (jobCents <= 0) throw new RangeError('A job must cost more than zero.');
  if (rates.customerFeeCents < 0) throw new RangeError('A customer fee cannot be negative.');
  const commissionCents = applyRate(jobCents, rates.commissionBps);
  return {
    jobCents,
    customerFeeCents: rates.customerFeeCents,
    totalCents: cents(jobCents + rates.customerFeeCents),
    commissionCents,
    workerCents: cents(jobCents - commissionCents),
  };
}

export function formatUsd(amount: Cents): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(
    amount / 100,
  );
}
