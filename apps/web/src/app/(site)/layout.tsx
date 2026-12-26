import { identity } from '@illdoit/shared';
import type { ReactNode } from 'react';

const pages = [
  ['/support', 'Help'],
  ['/terms', 'Terms of use'],
  ['/privacy', 'Privacy policy'],
  ['/cancellation', 'Cancellation policy'],
  ['/worker-agreement', 'Worker agreement'],
  ['/delete-account', 'Delete your account'],
] as const;

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="top">
        <a href="/">{identity.name}</a>
      </header>
      <main className="page">{children}</main>
      <footer className="foot">
        {pages.map(([href, label]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
      </footer>
    </>
  );
}
