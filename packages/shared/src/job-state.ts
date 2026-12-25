/**
 * The job lifecycle. The database enforces the same table inside server functions;
 * clients use this copy only to decide which actions to show.
 */
export const JOB_STATES = [
  'draft',
  'open',
  'booked',
  'en_route',
  'in_progress',
  'submitted',
  'disputed',
  'completed',
  'cancelled',
  'expired',
] as const;
export type JobState = (typeof JOB_STATES)[number];
export type JobActor = 'customer' | 'worker' | 'system' | 'admin';

interface Transition {
  from: JobState;
  to: JobState;
  actors: readonly JobActor[];
}

export const JOB_TRANSITIONS = {
  publish: { from: 'draft', to: 'open', actors: ['customer', 'system'] },
  discard: { from: 'draft', to: 'cancelled', actors: ['customer'] },
  book_direct: { from: 'draft', to: 'booked', actors: ['customer', 'system'] },
  accept_offer: { from: 'open', to: 'booked', actors: ['customer'] },
  withdraw: { from: 'open', to: 'cancelled', actors: ['customer', 'admin'] },
  expire: { from: 'open', to: 'expired', actors: ['system'] },
  head_out: { from: 'booked', to: 'en_route', actors: ['worker'] },
  start_booked: { from: 'booked', to: 'in_progress', actors: ['worker'] },
  start_arrived: { from: 'en_route', to: 'in_progress', actors: ['worker'] },
  cancel_booked: {
    from: 'booked',
    to: 'cancelled',
    actors: ['customer', 'worker', 'system', 'admin'],
  },
  cancel_en_route: {
    from: 'en_route',
    to: 'cancelled',
    actors: ['customer', 'worker', 'admin'],
  },
  submit: { from: 'in_progress', to: 'submitted', actors: ['worker'] },
  request_fix: { from: 'submitted', to: 'in_progress', actors: ['customer'] },
  approve: { from: 'submitted', to: 'completed', actors: ['customer'] },
  auto_release: { from: 'submitted', to: 'completed', actors: ['system'] },
  dispute_in_progress: { from: 'in_progress', to: 'disputed', actors: ['customer', 'worker'] },
  dispute_submitted: { from: 'submitted', to: 'disputed', actors: ['customer', 'worker'] },
  resolve_complete: { from: 'disputed', to: 'completed', actors: ['admin'] },
  resolve_cancel: { from: 'disputed', to: 'cancelled', actors: ['admin'] },
} as const satisfies Record<string, Transition>;

export type JobAction = keyof typeof JOB_TRANSITIONS;
export const JOB_ACTIONS = Object.keys(JOB_TRANSITIONS) as JobAction[];

export function availableActions(state: JobState, actor: JobActor): JobAction[] {
  return JOB_ACTIONS.filter((action) => {
    const t: Transition = JOB_TRANSITIONS[action];
    return t.from === state && t.actors.includes(actor);
  });
}

export function nextState(state: JobState, action: JobAction, actor: JobActor): JobState | null {
  return availableActions(state, actor).includes(action) ? JOB_TRANSITIONS[action].to : null;
}

export function isTerminal(state: JobState): boolean {
  return !JOB_ACTIONS.some((action) => JOB_TRANSITIONS[action].from === state);
}
