/**
 * The job lifecycle. The database enforces the same table inside server functions;
 * clients use this copy only to decide which actions to show.
 */
export const JOB_STATES = [
  'draft',
  'held',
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
  // "Something else" jobs wait here, unseen by workers, until they have a risk tier.
  hold: { from: 'draft', to: 'held', actors: ['system'] },
  release_hold: { from: 'held', to: 'open', actors: ['system', 'admin'] },
  reject_hold: { from: 'held', to: 'cancelled', actors: ['system', 'admin'] },
  withdraw_held: { from: 'held', to: 'cancelled', actors: ['customer'] },
  book_direct: { from: 'draft', to: 'booked', actors: ['customer', 'system'] },
  accept_offer: { from: 'open', to: 'booked', actors: ['customer'] },
  // Only on jobs where the customer turned on "first qualified person can take it".
  take_open: { from: 'open', to: 'booked', actors: ['worker'] },
  // The system takes down a weather visit when the storm turns out smaller.
  withdraw: { from: 'open', to: 'cancelled', actors: ['customer', 'system', 'admin'] },
  expire: { from: 'open', to: 'expired', actors: ['system'] },
  head_out: { from: 'booked', to: 'en_route', actors: ['worker'] },
  start_booked: { from: 'booked', to: 'in_progress', actors: ['worker'] },
  start_arrived: { from: 'en_route', to: 'in_progress', actors: ['worker'] },
  // A posted job goes back to other workers when its worker drops out.
  reopen_booked: { from: 'booked', to: 'open', actors: ['worker', 'system', 'admin'] },
  reopen_en_route: { from: 'en_route', to: 'open', actors: ['worker', 'system', 'admin'] },
  cancel_booked: {
    from: 'booked',
    to: 'cancelled',
    actors: ['customer', 'worker', 'system', 'admin'],
  },
  cancel_en_route: {
    from: 'en_route',
    to: 'cancelled',
    actors: ['customer', 'worker', 'system', 'admin'],
  },
  submit: { from: 'in_progress', to: 'submitted', actors: ['worker'] },
  request_fix: { from: 'submitted', to: 'in_progress', actors: ['customer'] },
  approve: { from: 'submitted', to: 'completed', actors: ['customer'] },
  auto_release: { from: 'submitted', to: 'completed', actors: ['system'] },
  // The system opens a dispute when started work stalls, so a job can never be stranded.
  dispute_in_progress: {
    from: 'in_progress',
    to: 'disputed',
    actors: ['customer', 'worker', 'system', 'admin'],
  },
  dispute_submitted: {
    from: 'submitted',
    to: 'disputed',
    actors: ['customer', 'worker', 'admin'],
  },
  // Allowed until the dispute window (a database setting) closes.
  dispute_completed: { from: 'completed', to: 'disputed', actors: ['customer', 'admin'] },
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
