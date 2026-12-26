import { may, read, reasonGiven, type Person } from '@/lib/staff';
import { moment, money, plain, statesWords } from '@/lib/words';
import { JobLink, Numbers, Table } from '@/ui/bits';
import { AskWhy, Change, Pick, Why } from '@/ui/form';

interface Member extends Person {
  email: string | null;
  phone: string | null;
  joined: string;
  closing_at: string | null;
  checks: { kind: string; status: string; problem: string | null; updated_at: string }[];
  licenses: {
    id: string;
    trade: string;
    state: string;
    number: string;
    expires_on: string;
    status: string;
  }[];
  worker: { status: string; about: string | null; state: string | null; services: number } | null;
  jobs: {
    id: string;
    title: string;
    state: string;
    price_cents: number | null;
    as: string;
    created_at: string;
  }[];
  concerns: {
    id: number;
    at: string;
    kind: string;
    detail: string | null;
    closed_at: string | null;
    note: string | null;
  }[];
  blocked_by: number;
  owes_cents: number;
  actions: { at: string; action: string; by: string | null; about: { note?: string } | null }[];
}

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const why = await reasonGiven(id);
  if (!why) return <AskWhy id={id} what="this person’s record" />;
  const m = await read<Member>('staff_member', { member: id, reason: why });
  const trust = await may('trust');
  return (
    <>
      <section>
        <h1>{m.name ?? 'No name yet'}</h1>
        <p>
          {plain(m.status)}. Joined {moment(m.joined)}.{' '}
          {m.closing_at ? `Asked to delete the account ${moment(m.closing_at)}.` : ''}
        </p>
        <Numbers
          of={[
            ['Jobs', m.jobs.length],
            ['Blocked by', m.blocked_by],
            ['Owes us', money(m.owes_cents)],
          ]}
        />
        <p>
          {m.email ?? 'No email'}, {m.phone ? `+${m.phone}` : 'no phone number'}
        </p>
        {m.worker ? (
          <p>
            Worker: {plain(m.worker.status).toLowerCase()}, {m.worker.services}{' '}
            {m.worker.services === 1 ? 'service' : 'services'}
            {m.worker.state ? `, ${m.worker.state}` : ''}. {m.worker.about}
          </p>
        ) : null}
        {trust && (m.name || m.worker?.about) ? (
          <details>
            <summary>Take down their name or description</summary>
            <Change
              row
              name="take_down_words"
              hidden={{ id }}
              buttons={[{ label: 'Take it down', kind: 'danger' }]}
            >
              <Pick
                label="Which"
                name="what"
                options={[
                  ...(m.name ? [['name', 'Name'] as [string, string]] : []),
                  ...(m.worker?.about ? [['about', 'Description'] as [string, string]] : []),
                ]}
              />
              <Why />
            </Change>
          </details>
        ) : null}
        {trust ? (
          <Change
            row
            name={m.status === 'suspended' ? 'restore' : 'suspend'}
            hidden={{ id }}
            buttons={[
              m.status === 'suspended'
                ? { label: 'Restore the account' }
                : { label: 'Suspend the account', kind: 'danger' },
            ]}
          >
            <Why />
          </Change>
        ) : null}
      </section>
      <section>
        <h2>Checks and licenses</h2>
        <Table
          heads={['What', 'Status', 'Why', 'When']}
          rows={[
            ...m.checks.map((c) => [
              c.kind === 'identity' ? 'ID' : 'Background',
              plain(c.status),
              c.problem ? plain(c.problem) : '',
              moment(c.updated_at),
            ]),
            ...m.licenses.map((l) => [
              `${plain(l.trade)}, ${l.state} ${l.number}`,
              plain(l.status),
              '',
              `Until ${l.expires_on}`,
            ]),
          ]}
        />
      </section>
      <section>
        <h2>Jobs</h2>
        <Table
          heads={['Job', 'As', 'State', 'Price', 'Made']}
          rows={m.jobs.map((j) => [
            <JobLink key="j" id={j.id}>
              {j.title}
            </JobLink>,
            plain(j.as),
            statesWords[j.state] ?? j.state,
            j.price_cents === null ? '' : money(j.price_cents),
            moment(j.created_at),
          ])}
        />
      </section>
      <section>
        <h2>Concerns and what we did</h2>
        <Table
          heads={['When', 'What', 'Detail']}
          rows={[
            ...m.concerns.map((c) => [
              moment(c.at),
              `${plain(c.kind)}${c.closed_at ? ', closed' : ', open'}`,
              [c.detail, c.note].filter(Boolean).join(' / '),
            ]),
            ...m.actions.map((a) => [
              moment(a.at),
              `${plain(a.action)} by ${a.by ?? 'the system'}`,
              a.about?.note ?? '',
            ]),
          ]}
        />
      </section>
    </>
  );
}
