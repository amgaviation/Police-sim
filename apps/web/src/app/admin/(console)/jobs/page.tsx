import { TRADES } from '@illdoit/shared';
import { may, read, type Person } from '@/lib/staff';
import { moment, money, plain, statesWords } from '@/lib/words';
import { Items, JobLink, Who } from '@/ui/bits';
import { Change, Field, Pick, Why } from '@/ui/form';

interface Job {
  id: string;
  title: string;
  state: string;
  held_for: string | null;
  tier: number | null;
  trade: string | null;
  service: string | null;
  price_cents: number | null;
  city: string;
  in_state: string;
  since: string;
  customer: Person | null;
  worker: Person | null;
  words: string | null;
}
const heldFor: Record<string, string> = {
  tier: 'Nobody has said how risky this kind of work is.',
  words: 'Its words suggest something we don’t allow, or that needs a license.',
  license: 'No approved license rule covers this work in this state.',
};

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; q?: string }>;
}) {
  const { state = 'held', q = '' } = await searchParams;
  const known = state in statesWords ? state : null;
  const [jobs, trust] = [
    await read<Job[]>('staff_jobs', { of_state: q ? null : known, query: q || null }),
    await may('trust'),
  ];
  return (
    <section>
      <h1>Jobs</h1>
      <form className="row" role="search">
        <Pick
          label="State"
          name="state"
          defaultValue={known ?? 'all'}
          options={[...Object.entries(statesWords), ['all', 'Every state']]}
        />
        <Field label="Or a title or job ID" name="q" defaultValue={q} />
        <button className="main">Show</button>
      </form>
      <Items of={jobs} none="No jobs here.">
        {(j) => (
          <>
            <div className="head">
              <h3>
                <JobLink id={j.id}>{j.title}</JobLink>
              </h3>
              <span className="muted">
                {statesWords[j.state] ?? j.state} since {moment(j.since)}
              </span>
            </div>
            <p>
              {j.city}, {j.in_state}.{' '}
              {j.price_cents === null ? 'Open to offers' : money(j.price_cents)}. Posted by{' '}
              <Who person={j.customer} />
              {j.worker ? (
                <>
                  , done by <Who person={j.worker} />
                </>
              ) : null}
            </p>
            {j.state === 'held' ? (
              <>
                <p>{heldFor[j.held_for ?? ''] ?? 'Held for a person to look at.'}</p>
                {j.words ? <p className="said">{j.words}</p> : null}
                {trust ? (
                  <Change
                    name="held"
                    hidden={{ id: j.id }}
                    buttons={[
                      { label: 'Post it', name: 'release', value: 'yes', kind: 'main' },
                      { label: 'Turn it down', name: 'release', value: 'no', kind: 'danger' },
                    ]}
                  >
                    {j.tier === null ? (
                      <div className="row">
                        <Pick
                          label="Who may do it"
                          name="tier"
                          options={[
                            ['', 'Pick one'],
                            ['1', '1: ID check'],
                            ['2', '2: ID and background check'],
                            ['3', '3: State license too'],
                          ]}
                        />
                        <Pick
                          label="Trade, for licensed work"
                          name="trade"
                          options={[
                            ['', 'None'],
                            ...TRADES.map((t): [string, string] => [t, plain(t)]),
                          ]}
                        />
                      </div>
                    ) : null}
                    <Why />
                  </Change>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </Items>
    </section>
  );
}
