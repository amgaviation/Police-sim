import { ask, rows } from './ask';
import { backend } from './backend';
import { people, type Brief, type Person } from './jobs';
import { useLoad } from './load';
import { useSession } from './session';

export interface Thread {
  job_id: string;
  worker_id: string;
  customer_id: string;
  last_at: string;
  last_body: string | null;
  last_from: string | null;
  customer_read_at: string;
  worker_read_at: string;
}
export const isUnread = (t: Thread, me: string) =>
  t.last_from !== null &&
  t.last_from !== me &&
  t.last_at > (me === t.customer_id ? t.customer_read_at : t.worker_read_at);

const readThreads = async () =>
  (await rows(
    backend.from('threads').select('*').order('last_at', { ascending: false }).limit(100),
  )) as Thread[];

export interface Conversation extends Thread {
  them: Person | null;
  title: string | null;
}
export const useInbox = (me: string | null) =>
  useLoad<Conversation[]>(me && `inbox:${me}`, async () => {
    const threads = await readThreads();
    const other = (t: Thread) => (t.customer_id === me ? t.worker_id : t.customer_id);
    const [who, jobs] = await Promise.all([
      people(threads.map(other)),
      rows(
        backend
          .from('jobs')
          .select('id, title, state')
          .in('id', [...new Set(threads.map((t) => t.job_id))]),
      ),
    ]);
    const titles = new Map(jobs.map((j) => [j.id, j.title]));
    const live = new Set(
      jobs.filter((j) => !['completed', 'cancelled', 'expired'].includes(j.state)).map((j) => j.id),
    );
    // A worker who is only offering cannot read the job itself, just its brief.
    await Promise.all(
      threads
        .filter((t) => !titles.has(t.job_id))
        .map(async (t) => {
          const [brief] = (await ask('job_brief', { job: t.job_id })) as Brief[];
          if (!brief) return;
          titles.set(t.job_id, brief.title);
          live.add(t.job_id);
        }),
    );
    // Every booking opens a conversation. Once it's over, an unused one is only clutter.
    return threads
      .filter((t) => t.last_body !== null || live.has(t.job_id))
      .map((t) => ({
        ...t,
        them: who[other(t)] ?? null,
        title: titles.get(t.job_id) ?? null,
      }));
  });

export interface Notice {
  id: number;
  at: string;
  title: string;
  body: string;
  /** The screen it is about. */
  link: string;
  read_at: string | null;
}
export const useNotices = (me: string | null) =>
  useLoad<Notice[]>(me && `notices:${me}`, () =>
    rows(
      backend
        .from('notices')
        .select('id, at, title, body, link, read_at')
        .order('at', { ascending: false })
        .limit(100),
    ),
  );

/** How many conversations and notices are new, for the tab. */
export function useUnread(): number {
  const { session } = useSession();
  const me = session.state === 'member' ? session.member.id : null;
  const { data } = useLoad(me && `unread:${me}`, async () => {
    const [threads, notices] = await Promise.all([
      readThreads(),
      rows(backend.from('notices').select('id').is('read_at', null).limit(100)),
    ]);
    return threads.filter((t) => isUnread(t, me ?? '')).length + notices.length;
  });
  return data ?? 0;
}
