import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { may, read } from '@/lib/staff';
import { Nav } from '@/ui/nav';
import { signOut } from '../actions';
import type { Home } from './page';

export const metadata: Metadata = { title: 'Console', robots: { index: false } };

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const { waiting } = await read<Home>('staff_home', { days: 1 });
  const [trust, finance, owner] = [await may('trust'), await may('finance'), await may('owner')];
  return (
    <div className="console">
      <nav aria-label="Console">
        <Nav
          items={[
            { href: '/admin', label: 'Today' },
            { href: '/admin/concerns', label: 'Concerns', waiting: waiting.concerns },
            { href: '/admin/jobs', label: 'Jobs', waiting: waiting.held_jobs + waiting.disputes },
            { href: '/admin/people', label: 'People' },
            ...(trust
              ? [
                  {
                    href: '/admin/checks',
                    label: 'Checks',
                    waiting: waiting.checks + waiting.licenses,
                  },
                  { href: '/admin/rules', label: 'License rules', waiting: waiting.rules },
                ]
              : []),
            ...(finance
              ? [
                  {
                    href: '/admin/money',
                    label: 'Money',
                    waiting: waiting.approvals + waiting.stuck_money,
                  },
                ]
              : []),
            { href: '/admin/catalog', label: 'Catalog' },
            ...(trust ? [{ href: '/admin/words', label: 'Word lists' }] : []),
            ...(finance ? [{ href: '/admin/settings', label: 'Settings' }] : []),
            ...(owner
              ? [
                  { href: '/admin/team', label: 'Team' },
                  { href: '/admin/log', label: 'Log' },
                ]
              : []),
          ]}
        />
        <form action={signOut}>
          <button>Sign out</button>
        </form>
      </nav>
      <main>{children}</main>
    </div>
  );
}
