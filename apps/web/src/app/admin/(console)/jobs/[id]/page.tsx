import { may, read, reasonGiven, type Person } from '@/lib/staff';
import { moment, money, plain, statesWords } from '@/lib/words';
import { Items, Table, Who } from '@/ui/bits';
import { AskWhy, Change, Field, Pick, Why } from '@/ui/form';

interface Payment {
  id: string;
  kind: string;
  part: string | null;
  cents: number;
  state: string;
  refunded_cents: number;
  bank_dispute: string | null;
  problem: string | null;
  paid_at: string | null;
  refunds: { id: string; cents: number; state: string; at: string }[];
  earning: { net_cents: number; state: string } | null;
}
interface Job {
  id: string;
  title: string;
  details: string | null;
  state: string;
  city: string;
  in_state: string;
  zip: string;
  customer: Person | null;
  worker: Person | null;
  price_cents: number | null;
  starts_at: string | null;
  events: {
    at: string;
    action: string;
    actor: string;
    reason: string | null;
    note: string | null;
  }[];
  messages: { at: string; from: string | null; text: string; flag: string | null }[];
  photos: { id: string; kind: string; held: boolean; video: boolean | null }[];
  payments: Payment[];
  waiting: { id: string; kind: string; cents: number }[] | null;
}

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const why = await reasonGiven(id);
  if (!why) return <AskWhy id={id} what="this job" />;
  const j = await read<Job>('staff_job', { job: id, reason: why });
  const [trust, finance, support] = [
    await may('trust'),
    await may('finance'),
    await may('support'),
  ];
  const paid = j.payments
    .filter((p) => p.kind === 'work' && p.state !== 'cancelled')
    .reduce((sum, p) => sum + p.cents - p.refunded_cents, 0);
  return (
    <>
      <section>
        <h1>{j.title}</h1>
        <p>
          {statesWords[j.state] ?? j.state} in {j.city}, {j.in_state} {j.zip}.
          {j.starts_at ? ` Starts ${moment(j.starts_at)}.` : ''}
          {j.price_cents === null ? '' : ` ${money(j.price_cents)}.`}
        </p>
        <p>
          Posted by <Who person={j.customer} />
          {j.worker ? (
            <>
              , done by <Who person={j.worker} />
            </>
          ) : null}
        </p>
        {j.details ? <p className="said">{j.details}</p> : null}
        {j.waiting ? (
          <p className="notice">
            {j.waiting.map((w) => `A ${w.kind} of ${money(w.cents)}`).join(', ')} is waiting for a
            second person to approve it.
          </p>
        ) : null}
      </section>
      {j.state === 'disputed' && support ? (
        <section>
          <h2>Settle the dispute</h2>
          <p>
            The customer has {money(paid)} in this job. What you give back comes out of what the
            worker earns; the rest goes to the worker.
          </p>
          <Change name="dispute" hidden={{ id }} buttons={[{ label: 'Settle it', kind: 'main' }]}>
            <Field
              label="Give back to the customer, in dollars"
              name="back"
              inputMode="decimal"
              placeholder="0"
              required
            />
            <Why label="Why this amount" />
          </Change>
        </section>
      ) : null}
      <section>
        <h2>Payments</h2>
        <Items of={j.payments} none="Nothing has been charged.">
          {(p) => (
            <>
              <div className="head">
                <h3>
                  {p.part ?? plain(p.kind)}: {money(p.cents)}
                </h3>
                <span className="muted">
                  {plain(p.state)}
                  {p.paid_at ? `, ${moment(p.paid_at)}` : ''}
                </span>
              </div>
              <p>
                {p.refunded_cents ? `${money(p.refunded_cents)} refunded. ` : ''}
                {p.earning
                  ? `The worker’s share is ${money(p.earning.net_cents)}, ${plain(p.earning.state).toLowerCase()}. `
                  : ''}
                {p.bank_dispute ? `Bank dispute: ${p.bank_dispute}. ` : ''}
                {p.problem ? `Problem: ${plain(p.problem)}.` : ''}
              </p>
              {finance && p.state === 'paid' && p.cents > p.refunded_cents ? (
                <details>
                  <summary>Refund some or all of it</summary>
                  <Change
                    row
                    name="refund"
                    hidden={{ id: p.id }}
                    buttons={[{ label: 'Refund', kind: 'danger' }]}
                  >
                    <Field label="Dollars" name="back" inputMode="decimal" required />
                    <Why />
                  </Change>
                </details>
              ) : null}
            </>
          )}
        </Items>
      </section>
      <section>
        <h2>What happened</h2>
        <Table
          heads={['When', 'What', 'By', 'Note']}
          rows={j.events.map((e) => [
            moment(e.at),
            plain(e.action),
            plain(e.actor),
            [e.reason && plain(e.reason), e.note].filter(Boolean).join(': '),
          ])}
        />
      </section>
      <section>
        <h2>Messages</h2>
        <Table
          heads={['When', 'From', 'Message']}
          rows={j.messages.map((m) => [
            moment(m.at),
            m.from ?? 'Someone who left',
            <span key="t" className="said">
              {m.text}
              {m.flag ? ` (${m.flag})` : ''}
            </span>,
          ])}
        />
      </section>
      <section>
        <h2>Photos</h2>
        {j.photos.length === 0 ? (
          <p className="muted">None.</p>
        ) : !trust && !support ? (
          <p className="muted">{j.photos.length}. Trust and support staff can open them.</p>
        ) : (
          <div className="photos">
            {j.photos.map((p) => (
              <figure key={p.id}>
                {p.video ? (
                  <video src={`/admin/photo/${p.id}`} controls preload="none" />
                ) : (
                  <img src={`/admin/photo/${p.id}`} alt={`${plain(p.kind)} photo`} loading="lazy" />
                )}
                <figcaption>
                  {plain(p.kind)}
                  {p.held ? ', waiting for a decision' : ''}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>
      {trust && j.state === 'completed' ? (
        <section>
          <h2>Take down a review’s words</h2>
          <p>
            Only for breaking a content rule, never for being negative. The stars stay either way.
          </p>
          <Change
            name="review"
            hidden={{ id }}
            buttons={[{ label: 'Take the words down', kind: 'danger' }]}
          >
            <div className="row">
              <Pick
                label="Review about"
                name="about"
                options={[j.customer, j.worker].flatMap((p) =>
                  p ? [[p.id, p.name ?? 'No name'] as [string, string]] : [],
                )}
              />
              <Pick
                label="Rule it breaks"
                name="rule"
                options={[
                  ['threat', 'Threat'],
                  ['hate', 'Hate'],
                  ['private_details', 'Private details'],
                  ['sexual', 'Sexual'],
                  ['not_this_job', 'Not about this job'],
                ]}
              />
            </div>
            <Why />
          </Change>
        </section>
      ) : null}
    </>
  );
}
