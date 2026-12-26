import Link from 'next/link';
import { read, type Person } from '@/lib/staff';
import { moment, plain } from '@/lib/words';
import { Table, Who } from '@/ui/bits';
import { Field } from '@/ui/form';

interface Entry {
  id: number;
  at: string;
  actor: Person | null;
  action: string;
  target: string;
  before: unknown;
  after: unknown;
}
const shown = (value: unknown) => {
  const text = value ? JSON.stringify(value) : '';
  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
};

export default async function LogPage({
  searchParams,
}: {
  searchParams: Promise<{ about?: string; before?: string }>;
}) {
  const { about = '', before } = await searchParams;
  const entries = await read<Entry[]>('staff_audit', {
    older_than: before && /^\d+$/.test(before) ? Number(before) : null,
    about: about || null,
  });
  const last = entries.at(-1);
  return (
    <section>
      <h1>Log</h1>
      <p>Every change and every record opened. Nobody can edit it.</p>
      <form className="row" role="search">
        <Field
          label="An action, or part of what it was done to"
          name="about"
          defaultValue={about}
        />
        <button className="main">Show</button>
      </form>
      <Table
        heads={['When', 'Who', 'Did', 'To', 'Before and after']}
        rows={entries.map((e) => [
          moment(e.at),
          e.actor ? <Who key="w" person={e.actor} /> : 'The system',
          plain(e.action),
          <span key="t" className="wrap">
            {e.target}
          </span>,
          <span key="b" className="wrap">
            {[shown(e.before), shown(e.after)].filter(Boolean).join(' → ')}
          </span>,
        ])}
      />
      {entries.length === 100 && last ? (
        <Link
          href={`/admin/log?${new URLSearchParams({ about, before: String(last.id) }).toString()}`}
        >
          Older
        </Link>
      ) : null}
    </section>
  );
}
