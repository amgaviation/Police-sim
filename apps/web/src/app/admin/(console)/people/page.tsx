import { read, type Person } from '@/lib/staff';
import { Items, Who } from '@/ui/bits';
import { Field } from '@/ui/form';

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const query = (await searchParams).q ?? '';
  const found = query
    ? await read<(Person & { worker: boolean; joined: string })[]>('staff_find_members', { query })
    : null;
  return (
    <section>
      <h1>People</h1>
      <form className="row" role="search">
        <Field
          label="Name, or the exact email"
          name="q"
          defaultValue={query}
          minLength={2}
          required
        />
        <button className="main">Find</button>
      </form>
      {found ? (
        <Items of={found} none="Nobody by that name or email.">
          {(p) => (
            <div className="head">
              <Who person={p} />
              <span className="muted">
                {p.worker ? 'Works here' : 'Customer'}, joined {p.joined}
              </span>
            </div>
          )}
        </Items>
      ) : null}
    </section>
  );
}
