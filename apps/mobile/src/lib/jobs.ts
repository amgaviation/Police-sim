import type { JobState, Question } from '@illdoit/shared';
import { ask, rows } from './ask';
import { backend } from './backend';
import { useLoad } from './load';
import { loadExtras, loadMoney, type Extra, type Part } from './money';
import { photoLinks } from './photos';

export type Answers = Record<string, string | string[] | number | boolean>;

/** What a worker sees of an open job. */
export interface Brief {
  id: string;
  title: string;
  details: string;
  answers: Answers;
  service_id: string | null;
  category: string | null;
  tier: number;
  pricing: string;
  price_cents: number | null;
  hours: number | null;
  earliest: string;
  latest: string;
  city: string;
  miles: number;
  first_come: boolean;
  invited: boolean;
  customer_name: string;
  customer_stars: number | null;
  customer_reviews: number;
  photos: number;
  my_offer: string | null;
  created_at: string;
  /** The clock at the address. */
  time_zone: string;
  /** Needed as soon as someone can come. */
  asap: boolean;
}

const columns =
  'id, customer_id, worker_id, service_id, title, details, answers, state, held_for, tier, pricing, price_cents, hours, fee_cents, earliest, latest, starts_at, ends_at, city, zip, time_zone, first_come, asap, plan_id, booked_by, created_at, booked_at, submitted_at, completed_at, state_since';
export interface Job {
  id: string;
  customer_id: string;
  worker_id: string | null;
  service_id: string | null;
  title: string;
  details: string;
  answers: Answers;
  state: JobState;
  held_for: 'tier' | 'words' | 'license' | null;
  pricing: string;
  price_cents: number | null;
  hours: number | null;
  fee_cents: number;
  earliest: string;
  latest: string;
  starts_at: string | null;
  ends_at: string | null;
  city: string;
  zip: string;
  time_zone: string;
  first_come: boolean;
  asap: boolean;
  /** The repeating or weather plan it is a visit of. */
  plan_id: string | null;
  booked_by: 'offer' | 'take' | 'direct' | null;
  created_at: string;
  submitted_at: string | null;
  completed_at: string | null;
  state_since: string;
}
/** Part of a longer job, with its own price and its own start. */
export interface Stage {
  title: string;
  cents: number;
  starts_at: string;
}
export interface Offer {
  id: string;
  job_id: string;
  worker_id: string;
  price_cents: number;
  hours: number | null;
  starts_at: string;
  minutes: number;
  message: string;
  /** For work paid in parts. */
  stages: Stage[] | null;
  state: 'sent' | 'withdrawn' | 'declined' | 'accepted' | 'lapsed';
}
export interface JobEvent {
  id: number;
  at: string;
  action: string;
  actor: 'customer' | 'worker' | 'system' | 'admin';
  reason: string | null;
  note: string | null;
}
export interface Person {
  user_id: string;
  name: string;
  stars: number | null;
  reviews: number;
}
export interface Address {
  line1: string | null;
  line2: string | null;
  city: string;
  state: string;
  zip: string;
  access_notes: string | null;
  shows_at: string | null;
}
export interface JobPhoto {
  id: string;
  kind: 'job' | 'before' | 'after';
  /** A video's is a picture from it. */
  uri: string;
  /** Where to play it from, when it is a video. */
  video: string | null;
  mine: boolean;
  /** A person is checking it first. Only the member who added it can see it. */
  held: boolean;
}
interface Review {
  stars: number;
  body: string;
}
export interface JobView {
  /** The caller's side of the job. A worker who has not been booked gets a brief instead. */
  job: Job | null;
  brief: Brief | null;
  offers: Offer[];
  events: JobEvent[];
  photos: JobPhoto[];
  people: Record<string, Person>;
  address: Address | null;
  /** People the customer asked for by name. */
  asked: string[];
  questions: Question[];
  myReview: Review | null;
  theirReview: Review | null;
  /** What it costs or earns, once someone is booked. */
  money: Part[];
  extras: Extra[];
}

export async function people(ids: (string | null)[]): Promise<Record<string, Person>> {
  const members = [...new Set(ids.filter((id) => id !== null))];
  if (members.length === 0) return {};
  const found = (await ask('names', { members })) as Person[];
  return Object.fromEntries(found.map((p) => [p.user_id, p]));
}

async function loadJob(id: string, me: string): Promise<JobView> {
  const { data, error } = await backend.from('jobs').select(columns).eq('id', id).maybeSingle();
  if (error) throw error;
  const job = data as Job | null;
  const brief = job ? null : (((await ask('job_brief', { job: id })) as Brief[])[0] ?? null);
  const service = (job ?? brief)?.service_id;
  const worker = job?.worker_id === me;
  const [offers, events, photos, reviews, invites, kind, address, money, extras] =
    await Promise.all([
      rows(backend.from('offers').select('*').eq('job_id', id).order('price_cents')),
      rows(
        backend
          .from('job_events')
          .select('id, at, action, actor, reason, note')
          .eq('job_id', id)
          .order('id'),
      ),
      rows(
        backend
          .from('job_photos')
          .select('id, kind, added_by, held, video')
          .eq('job_id', id)
          .order('added_at'),
      ),
      ask('job_reviews', { job: id }),
      rows(backend.from('job_invites').select('worker_id').eq('job_id', id)),
      service
        ? rows(backend.from('services').select('questions').eq('id', service))
        : Promise.resolve([]),
      worker
        ? // Refused once the job is over. The page then simply has no address.
          ask('job_address', { job: id }).then(
            (found) => (found as Address[])[0] ?? null,
            () => null,
          )
        : Promise.resolve(null),
      job?.worker_id ? loadMoney(id) : Promise.resolve([]),
      job?.worker_id ? loadExtras(id) : Promise.resolve([]),
    ]);
  const links = await photoLinks(
    photos.flatMap((p) => (p.video ? [p.id, `${p.id}-still`] : [p.id])),
  );
  const others = [
    job?.customer_id ?? null,
    job?.worker_id ?? null,
    ...offers.map((o) => o.worker_id),
    ...invites.map((i) => i.worker_id),
  ];
  return {
    job,
    brief,
    offers: offers as unknown as Offer[],
    money,
    extras,
    events: events as JobEvent[],
    photos: photos.flatMap((p) => {
      const uri = links[p.video ? `${p.id}-still` : p.id];
      return uri
        ? [
            {
              id: p.id,
              kind: p.kind as JobPhoto['kind'],
              uri,
              video: p.video ? (links[p.id] ?? null) : null,
              mine: p.added_by === me,
              held: p.held,
            },
          ]
        : [];
    }),
    people: await people(others.filter((other) => other !== me)),
    address,
    questions: (kind[0]?.questions ?? []) as unknown as Question[],
    asked: invites.map((i) => i.worker_id),
    myReview: reviews.find((r) => r.mine) ?? null,
    theirReview: reviews.find((r) => !r.mine) ?? null,
  };
}
export const useJob = (id: string, me: string | null) =>
  useLoad(me && `job:${id}:${me}`, () => loadJob(id, me ?? ''));

export interface Mine {
  jobs: Job[];
  /** Offers waiting on each of the member's open jobs. */
  offers: Record<string, number>;
  /** Jobs this member has offered to do and is waiting to hear about. */
  sent: (Offer & { job: Brief | null })[];
  people: Record<string, Person>;
}
export const useMyJobs = (me: string | null) =>
  useLoad<Mine>(me && `mine:${me}`, async () => {
    const [jobs, mine] = await Promise.all([
      rows(
        backend.from('jobs').select(columns).order('created_at', { ascending: false }).limit(200),
      ),
      rows(
        backend
          .from('offers')
          .select('*')
          .eq('worker_id', me ?? '')
          .eq('state', 'sent')
          .limit(200),
      ),
    ]);
    const all = jobs as Job[];
    const sent = mine as unknown as Offer[];
    const open = all
      .filter((j) => j.customer_id === me && j.state === 'open')
      .slice(0, 100)
      .map((j) => j.id);
    const waiting: Record<string, number> = {};
    if (open.length > 0) {
      const offers = await rows(
        backend.from('offers').select('job_id').in('job_id', open).eq('state', 'sent').limit(500),
      );
      for (const o of offers) waiting[o.job_id] = (waiting[o.job_id] ?? 0) + 1;
    }
    const briefs = await Promise.all(
      sent.map(async (o) => ((await ask('job_brief', { job: o.job_id })) as Brief[])[0] ?? null),
    );
    return {
      jobs: all,
      offers: waiting,
      sent: sent.map((o, i) => ({ ...o, job: briefs[i] ?? null })),
      people: await people(
        all.flatMap((j) => [j.customer_id, j.worker_id]).filter((id) => id !== me),
      ),
    };
  });
