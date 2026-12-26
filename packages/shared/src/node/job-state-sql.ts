import { JOB_ACTIONS, JOB_TRANSITIONS } from '../job-state.ts';

/** The rows of private.job_transitions. A test checks the migration holds exactly this text. */
export function jobTransitionsSql(): string {
  const rows = JOB_ACTIONS.map((action) => {
    const { from, to, actors } = JOB_TRANSITIONS[action];
    return `  ('${action}', '${from}', '${to}', '{${actors.join(',')}}')`;
  });
  return `insert into private.job_transitions (action, from_state, to_state, actors) values\n${rows.join(',\n')};`;
}
