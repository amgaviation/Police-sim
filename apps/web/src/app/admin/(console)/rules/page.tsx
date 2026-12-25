import { read } from '@/lib/staff';
import { plain } from '@/lib/words';
import { Items } from '@/ui/bits';
import { Change, Field, Pick } from '@/ui/form';

interface Rule {
  id: number;
  state: string;
  trade: string;
  service_id: string | null;
  license_required: boolean;
  license_name: string | null;
  source_url: string;
  status: string;
  reviewer: string | null;
  reviewed_at: string | null;
}

export default async function RulesPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  const asked = (await searchParams).state?.toUpperCase();
  const state = asked && /^[A-Z]{2}$/.test(asked) ? asked : null;
  const { trades, rules } = await read<{ trades: string[]; rules: Rule[] }>('staff_rules', {
    in_state: state,
  });
  const order = ['unconfirmed', 'approved', 'rejected'];
  const sorted = rules.toSorted((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return (
    <>
      <section>
        <h1>License rules</h1>
        <p>
          Licensed work stays blocked in a state until a rule here is approved. Approving one says
          you read the official page and it says this.
        </p>
        <form className="row" role="search">
          <Field label="State, like MI" name="state" maxLength={2} defaultValue={state ?? ''} />
          <button className="main">Show</button>
        </form>
        <Items of={sorted} none="No rules yet. Work that needs one is held for a person.">
          {(r) => (
            <>
              <div className="head">
                <h3>
                  {r.state}, {plain(r.trade).toLowerCase()}
                  {r.service_id ? ` (${plain(r.service_id).toLowerCase()} only)` : ''}
                </h3>
                <span className="muted">
                  {plain(r.status)}
                  {r.reviewer ? ` by ${r.reviewer}` : ''}
                </span>
              </div>
              <p>
                {r.license_required
                  ? `Needs ${r.license_name ?? 'a license'}. `
                  : 'No license needed. '}
                <a
                  href={r.source_url.startsWith('https://') ? r.source_url : undefined}
                  target="_blank"
                  rel="noreferrer"
                >
                  Official page
                </a>
              </p>
              {r.status === 'rejected' ? null : (
                <Change
                  row
                  name="rule"
                  hidden={{ id: r.id }}
                  buttons={[
                    ...(r.status === 'unconfirmed'
                      ? [{ label: 'Approve', name: 'approve', value: 'yes', kind: 'main' as const }]
                      : []),
                    { label: 'Reject', name: 'approve', value: 'no', kind: 'danger' },
                  ]}
                >
                  {r.status === 'unconfirmed' ? (
                    <label className="check">
                      <input type="checkbox" name="read" value="yes" />I opened the page and it says
                      this
                    </label>
                  ) : null}
                </Change>
              )}
            </>
          )}
        </Items>
      </section>
      <section>
        <h2>Add a rule</h2>
        <Change name="add_rule" buttons={[{ label: 'Add it', kind: 'main' }]}>
          <div className="row">
            <Field label="State" name="state" maxLength={2} required />
            <Pick
              label="Trade"
              name="trade"
              options={trades.toSorted().map((t) => [t, plain(t)])}
            />
            <Pick
              label="License needed"
              name="required"
              options={[
                ['yes', 'Yes'],
                ['no', 'No'],
              ]}
            />
          </div>
          <div className="row">
            <Field label="Only for one service, by its ID (optional)" name="service" />
            <Field label="What the license is called" name="name" />
          </div>
          <Field label="Link to the official state page" name="url" type="url" required />
        </Change>
      </section>
    </>
  );
}
