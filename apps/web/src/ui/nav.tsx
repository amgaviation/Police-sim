'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Nav({ items }: { items: { href: string; label: string; waiting?: number }[] }) {
  const path = usePathname();
  return items.map(({ href, label, waiting }) => {
    const here = href === '/admin' ? path === href : path.startsWith(href);
    return (
      <Link key={href} href={href} prefetch={false} aria-current={here ? 'page' : undefined}>
        {label}
        {waiting ? (
          <span className="count" aria-label={`${waiting} waiting`}>
            {waiting}
          </span>
        ) : null}
      </Link>
    );
  });
}
