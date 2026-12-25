import { read } from '@/lib/staff';
import { money } from '@/lib/words';
import { Numbers, Table } from '@/ui/bits';
import Link from 'next/link';

export interface Home {
  waiting: Record<
    | 'concerns'
    | 'urgent'
    | 'held_jobs'
    | 'disputes'
    | 'checks'
    | 'licenses'
    | 'rules'
    | 'approvals'
    | 'stuck_money',
    number
  >;
  numbers: Record<
    | 'joined'
    | 'live_workers'
    | 'posted'
    | 'booked'
    | 'completed'
    | 'disputed'
    | 'paid_cents'
    | 'refunded_cents'
    | 'revenue_cents',
    number
  > & { hours_to_first_offer: number | null };
  by_day: { day: string; posted: number; completed: number }[] | null;
  last_reconciled: { day: string; matched: number; problems: unknown } | null;
}

export default async function TodayPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const asked = (await searchParams).days;
  const shown = [7, 30, 90].find((d) => String(d) === asked) ?? 30;
  const {
    waiting: w,
    numbers: n,
    by_day,
    last_reconciled: day,
  } = await read<Home>('staff_home', {
    days: shown,
  });
  const open = [
    [w.urgent, 'urgent concern', 'urgent concerns', '/admin/concerns'],
    [w.concerns - w.urgent, 'other concern', 'other concerns', '/admin/concerns'],
    [w.held_jobs, 'job held for a look', 'jobs held for a look', '/admin/jobs?state=held'],
    [w.disputes, 'dispute', 'disputes', '/admin/jobs?state=disputed'],
    [w.checks, 'ID or background check', 'ID or background checks', '/admin/checks'],
    [w.licenses, 'license', 'licenses', '/admin/checks'],
    [
      w.approvals,
      'refund that needs a second person',
      'refunds that need a second person',
      '/admin/money',
    ],
    [w.stuck_money, 'payment that is stuck', 'payments that are stuck', '/admin/money'],
  ] as const;
  const busy = open.filter(([many]) => many > 0);
  return (
    <>
      <section>
        <h1>Today</h1>
        {busy.length === 0 ? (
          <p>Nothing is waiting for a person.</p>
        ) : (
          <ul className="items">
            {busy.map(([many, one, what, href]) => (
              <li key={what}>
                <Link href={href}>
                  {many} {many === 1 ? one : what}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <div className="head">
          <h2>Last {shown} days</h2>
          <p className="row">
            {[7, 30, 90].map((d) => (
              <Link key={d} href={`/admin?days=${d}`} aria-current={d === shown || undefined}>
                {d} days
              </Link>
            ))}
          </p>
        </div>
        <Numbers
          of={[
            ['Joined', n.joined],
            ['Workers live now', n.live_workers],
            ['Jobs posted', n.posted],
            ['Booked', n.booked],
            ['Finished', n.completed],
            ['Had a problem', n.disputed],
            ['Hours to first offer', n.hours_to_first_offer ?? 'None yet'],
            ['Customers paid', money(n.paid_cents)],
            ['Refunded', money(n.refunded_cents)],
            ['We kept', money(n.revenue_cents)],
          ]}
        />
        <p className="muted">
          {day
            ? `Our books were last checked against the payment provider for ${day.day}: ${day.matched} matched.`
            : 'Our books haven’t been checked against the payment provider yet. That happens every day.'}
        </p>
      </section>
      <section>
        <h2>By day</h2>
        <Table
          heads={['Day', 'Posted', 'Finished']}
          rows={(by_day ?? [])
            .filter((d) => d.posted || d.completed)
            .reverse()
            .map((d) => [d.day, d.posted, d.completed])}
        />
      </section>
    </>
  );
}
