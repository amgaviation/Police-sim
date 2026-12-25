import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { availableActions, isTerminal, JOB_STATES, nextState } from './job-state.ts';
import { jobTransitionsSql } from './node/job-state-sql.ts';

describe('job state machine', () => {
  it('matches the copy the database enforces', () => {
    const migration = readFileSync(
      new URL('../../../supabase/migrations/20261225060000_jobs.sql', import.meta.url),
      'utf8',
    );
    expect(migration).toContain(jobTransitionsSql());
  });
  it('ends only in cancelled and expired, since a completed job can still be disputed', () => {
    expect(JOB_STATES.filter(isTerminal)).toEqual(['cancelled', 'expired']);
  });
  it('lets only the customer approve', () => {
    expect(nextState('submitted', 'approve', 'customer')).toBe('completed');
    expect(nextState('submitted', 'approve', 'worker')).toBeNull();
    expect(availableActions('submitted', 'worker')).toEqual(['dispute_submitted']);
  });
});
