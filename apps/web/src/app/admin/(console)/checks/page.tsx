import Link from 'next/link';
import { read, type Person } from '@/lib/staff';
import { moment, plain } from '@/lib/words';
import { Items, Who } from '@/ui/bits';
import { Change, Pick, Why } from '@/ui/form';

interface Check {
  member: Person | null;
  kind: 'identity' | 'background';
  problem: string | null;
  at: string;
  ref: string | null;
  id_ref: string | null;
  same_person: Person[] | null;
}
interface License {
  id: string;
  member: Person | null;
  trade: string;
  state: string;
  number: string;
  expires_on: string;
  added_at: string;
  also_held_by: Person[] | null;
  rules: { name: string | null; url: string; status: string }[];
}
/** Only addresses at the provider, built from an ID that looks like one of theirs. */
function providerPage(kind: Check['kind'], ref: string | null) {
  if (!ref || !/^[A-Za-z0-9_]{6,80}$/.test(ref)) return null;
  if (kind === 'background') return `https://dashboard.checkr.com/reports/${ref}`;
  return ref.startsWith('vs_')
    ? `https://dashboard.stripe.com/identity/verification-sessions/${ref}`
    : null;
}
const People = ({ of }: { of: Person[] }) =>
  of.map((p, i) => (
    <span key={p.id}>
      {i ? ', ' : ''}
      <Who person={p} />
    </span>
  ));
/** License rules carry a link someone typed. */
const safe = (url: string) => (url.startsWith('https://') ? url : undefined);

export default async function ChecksPage({
  searchParams,
}: {
  searchParams: Promise<{ licenses?: string }>;
}) {
  const approved = (await searchParams).licenses === 'approved';
  const checks = await read<Check[]>('staff_checks');
  const licenses = await read<License[]>('staff_licenses', {
    of_status: approved ? 'approved' : 'pending',
  });
  return (
    <>
      <section>
        <h1>Checks</h1>
        <Items
          of={checks.map((c) => ({ ...c, id: `${c.member?.id ?? ''}${c.kind}` }))}
          none="No ID or background check needs a person."
        >
          {(c) => {
            const page = providerPage(c.kind, c.ref);
            const idPage = providerPage('identity', c.id_ref);
            const whose = c.kind === 'identity' || c.problem === 'unsure';
            return (
              <>
                <div className="head">
                  <h3>
                    {c.kind === 'identity' ? 'ID check' : 'Background check'}:{' '}
                    <Who person={c.member} />
                  </h3>
                  <span className="muted">{moment(c.at)}</span>
                </div>
                <p>
                  {c.problem ? `${plain(c.problem)}. ` : ''}
                  {page ? (
                    <a href={page} target="_blank" rel="noreferrer">
                      Open it at the provider
                    </a>
                  ) : null}
                </p>
                {c.same_person?.length ? (
                  <p>
                    The same ID may belong to <People of={c.same_person} />.
                  </p>
                ) : null}
                {c.kind === 'background' && whose ? (
                  <p>
                    The report is clear, but the name or birthday on it isn’t the one on their ID.{' '}
                    {idPage ? (
                      <a href={idPage} target="_blank" rel="noreferrer">
                        Compare it with their ID check
                      </a>
                    ) : null}
                  </p>
                ) : null}
                {whose ? (
                  <Change
                    row
                    name="check"
                    hidden={{ id: c.member?.id ?? '', kind: c.kind }}
                    buttons={[
                      { label: 'It’s them', name: 'pass', value: 'yes', kind: 'main' },
                      { label: 'Not confirmed', name: 'pass', value: 'no', kind: 'danger' },
                    ]}
                  >
                    <Why />
                  </Change>
                ) : (
                  <p className="muted">
                    Decide this at the provider. It sends the notices the law requires, waits the
                    right time, and tells us the result.
                  </p>
                )}
              </>
            );
          }}
        </Items>
      </section>
      <section>
        <div className="head">
          <h2>{approved ? 'Approved licenses' : 'Licenses'}</h2>
          <Link href={approved ? '/admin/checks' : '/admin/checks?licenses=approved'}>
            {approved ? 'See waiting ones' : 'See approved ones'}
          </Link>
        </div>
        <Items of={licenses} none={approved ? 'None approved yet.' : 'No license is waiting.'}>
          {(l) => (
            <>
              <div className="head">
                <h3>
                  {l.state} {plain(l.trade).toLowerCase()}, number {l.number}
                </h3>
                <span className="muted">Until {l.expires_on}</span>
              </div>
              <p>
                <Who person={l.member} />, sent {moment(l.added_at)}
              </p>
              {l.also_held_by?.length ? (
                <p className="problem">
                  The same number is on the account of <People of={l.also_held_by} />.
                </p>
              ) : null}
              {l.rules.length ? (
                <ul>
                  {l.rules.map((r) => (
                    <li key={r.url}>
                      <a href={safe(r.url)} target="_blank" rel="noreferrer">
                        {r.name ?? 'State page'}
                      </a>{' '}
                      ({r.status})
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  No rule for this trade and state yet. Look it up on the state’s site.
                </p>
              )}
              <Change
                name="license"
                hidden={{ id: l.id }}
                buttons={[
                  ...(approved
                    ? []
                    : [{ label: 'Approve', name: 'approve', value: 'yes', kind: 'main' } as const]),
                  {
                    label: approved ? 'Take it back' : 'Turn down',
                    name: 'approve',
                    value: 'no',
                    kind: 'danger',
                  },
                ]}
              >
                <div className="row">
                  <Pick
                    label={approved ? 'Why' : 'If you turn it down, why'}
                    name="problem"
                    options={[
                      ['not_found', 'Not in the state’s records'],
                      ['other_name', 'In someone else’s name'],
                      ['expired', 'Expired'],
                      ['wrong_trade', 'For other work'],
                      ['not_active', 'Suspended or inactive'],
                      ['other', 'Something else'],
                    ]}
                  />
                  <Why label="What you found, and where" />
                </div>
              </Change>
            </>
          )}
        </Items>
      </section>
    </>
  );
}
