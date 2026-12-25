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
  rules: { name: string | null; url: string; status: string }[];
}
/** Only addresses at the provider, built from an ID that looks like one of theirs. */
function providerPage({ kind, ref }: Check) {
  if (!ref || !/^[A-Za-z0-9_]{6,80}$/.test(ref)) return null;
  if (kind === 'background') return `https://dashboard.checkr.com/reports/${ref}`;
  return ref.startsWith('vs_')
    ? `https://dashboard.stripe.com/identity/verification-sessions/${ref}`
    : null;
}
/** License rules carry a link someone typed. */
const safe = (url: string) => (url.startsWith('https://') ? url : undefined);

export default async function ChecksPage() {
  const checks = await read<Check[]>('staff_checks');
  const licenses = await read<License[]>('staff_licenses');
  return (
    <>
      <section>
        <h1>Checks</h1>
        <Items
          of={checks.map((c) => ({ ...c, id: `${c.member?.id ?? ''}${c.kind}` }))}
          none="No ID or background check needs a person."
        >
          {(c) => {
            const page = providerPage(c);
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
                    The same ID may belong to{' '}
                    {c.same_person.map((p, i) => (
                      <span key={p.id}>
                        {i ? ', ' : ''}
                        <Who person={p} />
                      </span>
                    ))}
                    .
                  </p>
                ) : null}
                {c.kind === 'identity' ? (
                  <Change
                    row
                    name="identity"
                    hidden={{ id: c.member?.id ?? '' }}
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
        <h2>Licenses</h2>
        <Items of={licenses} none="No license is waiting.">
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
                  { label: 'Approve', name: 'approve', value: 'yes', kind: 'main' },
                  { label: 'Turn down', name: 'approve', value: 'no', kind: 'danger' },
                ]}
              >
                <div className="row">
                  <Pick
                    label="If you turn it down, why"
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
