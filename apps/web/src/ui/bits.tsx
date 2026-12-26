import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Person } from '@/lib/staff';

export function Who({ person }: { person: Person | null }) {
  if (!person) return <span className="muted">Someone who left</span>;
  return (
    <Link href={`/admin/people/${person.id}`} prefetch={false}>
      {person.name ?? 'No name yet'}
      {person.status === 'active' ? '' : ` (${person.status})`}
    </Link>
  );
}
export const JobLink = ({ id, children }: { id: string; children: ReactNode }) => (
  <Link href={`/admin/jobs/${id}`} prefetch={false}>
    {children}
  </Link>
);
/** A list of things to deal with, or a line saying there are none. */
export function Items<T extends { id: string | number }>({
  of,
  none,
  children,
}: {
  of: T[];
  none: string;
  children: (item: T) => ReactNode;
}) {
  if (of.length === 0) return <p className="muted">{none}</p>;
  return (
    <ul className="items">
      {of.map((item) => (
        <li key={item.id}>{children(item)}</li>
      ))}
    </ul>
  );
}
export function Numbers({ of }: { of: [string, ReactNode][] }) {
  return (
    <dl className="numbers">
      {of.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Table({ heads, rows }: { heads: string[]; rows: ReactNode[][] }) {
  if (rows.length === 0) return <p className="muted">None.</p>;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
