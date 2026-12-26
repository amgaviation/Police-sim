import { read, type Person } from '@/lib/staff';
import { moment, money, plain } from '@/lib/words';
import { Items, JobLink, Table, Who } from '@/ui/bits';
import { Change } from '@/ui/form';

interface Money {
  approvals: {
    id: string;
    kind: string;
    cents: number;
    note: string | null;
    at: string;
    by: Person | null;
    mine: boolean;
    job: string | null;
  }[];
  stuck: {
    id: string;
    kind: string;
    cents: number | null;
    problem: string | null;
    at: string;
    job: string | null;
  }[];
  failed_refunds: {
    id: string;
    cents: number;
    at: string;
    job: string;
    customer: Person | null;
  }[];
  balances: Record<string, number>;
  days: { day: string; matched: number; problems: unknown }[];
}

export default async function MoneyPage() {
  const m = await read<Money>('staff_money');
  const total = Object.values(m.balances).reduce((a, b) => a + b, 0);
  return (
    <>
      <section>
        <h1>Money</h1>
        <h2>Waiting for a second person</h2>
        <Items of={m.approvals} none="Nothing is waiting.">
          {(a) => (
            <>
              <div className="head">
                <h3>
                  {plain(a.kind)}: {money(a.cents)}
                </h3>
                <span className="muted">{moment(a.at)}</span>
              </div>
              <p>
                Asked by <Who person={a.by} />
                {a.job ? (
                  <>
                    {' '}
                    for <JobLink id={a.job}>this job</JobLink>
                  </>
                ) : null}
              </p>
              <p className="said">{a.note}</p>
              <Change
                name="approval"
                hidden={{ id: a.id }}
                buttons={[
                  // Whoever asked can take it back, but not approve it.
                  ...(a.mine
                    ? []
                    : [{ label: 'Approve', name: 'approve', value: 'yes', kind: 'main' as const }]),
                  { label: a.mine ? 'Take it back' : 'Turn it down', name: 'approve', value: 'no' },
                ]}
              />
            </>
          )}
        </Items>
      </section>
      <section>
        <h2>Stuck</h2>
        <Items of={m.stuck} none="Every payment is moving.">
          {(s) => (
            <>
              <div className="head">
                <h3>
                  {plain(s.kind)}
                  {s.cents === null ? '' : `: ${money(s.cents)}`}
                </h3>
                <span className="muted">Since {moment(s.at)}</span>
              </div>
              <p>
                {s.problem}
                {s.job ? (
                  <>
                    {' '}
                    <JobLink id={s.job}>Open the job</JobLink>
                  </>
                ) : null}
              </p>
              <Change name="retry_money" hidden={{ id: s.id }} buttons={[{ label: 'Try again' }]} />
            </>
          )}
        </Items>
      </section>
      <section>
        <h2>Refunds the bank sent back</h2>
        <Items of={m.failed_refunds} none="None.">
          {(r) => (
            <>
              <p>
                {money(r.cents)} to <Who person={r.customer} /> for{' '}
                <JobLink id={r.job}>this job</JobLink>, {moment(r.at)}
              </p>
              <Change
                name="retry_refund"
                hidden={{ id: r.id }}
                buttons={[{ label: 'Try again' }]}
              />
            </>
          )}
        </Items>
      </section>
      <section>
        <h2>The books</h2>
        <p className={total === 0 ? 'muted' : 'problem'}>
          {total === 0
            ? 'Every entry has its match. Money we hold or are owed is positive; money we owe or earned is negative.'
            : `The books are off by ${money(total)}. Stop refunds and tell an engineer.`}
        </p>
        <Table
          heads={['Account', 'Balance']}
          rows={Object.entries(m.balances)
            .toSorted()
            .map(([account, cents]) => [plain(account), money(cents)])}
        />
      </section>
      <section>
        <h2>Checked against the provider</h2>
        <Table
          heads={['Day', 'Matched', 'Problems']}
          rows={m.days.map((d) => [
            d.day,
            d.matched,
            Array.isArray(d.problems) && d.problems.length > 0 ? (
              <span key="p" className="said">
                {JSON.stringify(d.problems)}
              </span>
            ) : (
              'None'
            ),
          ])}
        />
      </section>
    </>
  );
}
