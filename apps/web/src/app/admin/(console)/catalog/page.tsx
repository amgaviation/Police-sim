import Link from 'next/link';
import { may, read } from '@/lib/staff';
import { Items } from '@/ui/bits';
import { Change, Field, Pick } from '@/ui/form';

export interface CatalogRow {
  id: string;
  category_id: string;
  name: string;
  tier: number;
  enabled: boolean;
  synonyms: string[];
  trade: string | null;
  gate: string | null;
  pricing: string[];
  questions: unknown[];
  photos: string[];
}
export interface Catalog {
  categories: { id: string; name: string; position: number; enabled: boolean; services: number }[];
  services: CatalogRow[];
}

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; in?: string }>;
}) {
  const { q = '', in: category = '' } = await searchParams;
  const { categories, services } = await read<Catalog>('staff_catalog', {
    query: q || null,
    category: category || null,
  });
  const trust = await may('trust');
  const total = categories.reduce((sum, c) => sum + c.services, 0);
  return (
    <>
      <section>
        <div className="head">
          <h1>Catalog</h1>
          {trust ? (
            <Link href={`/admin/catalog/new${category ? `?in=${category}` : ''}`}>
              Add a service
            </Link>
          ) : null}
        </div>
        <p>
          {total} services in {categories.length} categories.
        </p>
        <form className="row" role="search">
          <Field label="Service name" name="q" defaultValue={q} />
          <Pick
            label="Category"
            name="in"
            defaultValue={category}
            options={[
              ['', 'Every category'],
              ...categories.map((c): [string, string] => [c.id, c.name]),
            ]}
          />
          <button className="main">Show</button>
        </form>
        {q || category ? (
          <Items of={services} none="No service matches.">
            {(s) => (
              <div className="head">
                <Link href={`/admin/catalog/${s.id}`} prefetch={false}>
                  {s.name}
                </Link>
                <span className="muted">
                  Tier {s.tier}
                  {s.enabled ? '' : ', off'}
                </span>
              </div>
            )}
          </Items>
        ) : null}
      </section>
      {trust ? (
        <section>
          <h2>Categories</h2>
          <Items of={categories} none="None.">
            {(c) => (
              <Change
                row
                name="category"
                hidden={{ id: c.id }}
                buttons={[
                  { label: 'Save', name: 'enabled', value: c.enabled ? 'yes' : 'no' },
                  c.enabled
                    ? { label: 'Turn off', name: 'enabled', value: 'no' }
                    : { label: 'Turn on', name: 'enabled', value: 'yes' },
                ]}
              >
                <Field
                  label={`Name (${c.services} services)`}
                  name="name"
                  defaultValue={c.name}
                  required
                />
                <Field
                  label="Place in the list"
                  name="place"
                  defaultValue={c.position}
                  inputMode="numeric"
                  required
                />
              </Change>
            )}
          </Items>
          <h3>Add a category</h3>
          <Change row name="category" hidden={{ enabled: 'yes' }} buttons={[{ label: 'Add it' }]}>
            <Field label="ID, like window-care" name="id" pattern="[a-z0-9\-]+" required />
            <Field label="Name" name="name" required />
            <Field label="Place in the list" name="place" inputMode="numeric" required />
          </Change>
        </section>
      ) : null}
    </>
  );
}
