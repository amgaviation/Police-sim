import { read, type Person } from '@/lib/staff';
import { Items } from '@/ui/bits';
import { Change, Field, Pick } from '@/ui/form';

const roles: [string, string][] = [
  ['support', 'Support: settles disputes'],
  ['trust', 'Trust: people, checks, posts, catalog'],
  ['finance', 'Finance: refunds, settings'],
  ['owner', 'Owner: everything, and the team'],
];

export default async function TeamPage() {
  const team =
    await read<(Person & { email: string; roles: string[]; second_factor: boolean })[]>(
      'staff_team',
    );
  return (
    <>
      <section>
        <h1>Team</h1>
        <Items of={team} none="Nobody.">
          {(p) => (
            <>
              <div className="head">
                <h3>{p.name ?? p.email}</h3>
                <span className={p.second_factor ? 'muted' : 'problem'}>
                  {p.second_factor ? 'Authenticator set up' : 'No authenticator yet, so no access'}
                </span>
              </div>
              <p className="muted">{p.email}</p>
              <div className="row">
                {p.roles.map((role) => (
                  <Change
                    key={role}
                    name="team"
                    hidden={{ email: p.email, role, on: 'no' }}
                    buttons={[{ label: `Take away ${role}` }]}
                  />
                ))}
              </div>
            </>
          )}
        </Items>
      </section>
      <section>
        <h2>Add someone</h2>
        <p>They need an account first. Join in the app with their work email.</p>
        <Change
          row
          name="team"
          hidden={{ on: 'yes' }}
          buttons={[{ label: 'Add them', kind: 'main' }]}
        >
          <Field label="Their email" name="email" type="email" required />
          <Pick label="Role" name="role" options={roles} />
        </Change>
      </section>
    </>
  );
}
