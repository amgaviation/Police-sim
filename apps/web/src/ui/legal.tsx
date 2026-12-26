import type { ReactNode } from 'react';

export const share = (bps: number) => `${bps / 100}%`;
export const dollars = (cents: number) =>
  (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    trailingZeroDisplay: 'stripIfInteger',
  });

export function Legal({
  title,
  version,
  children,
}: {
  title: string;
  version: string;
  children: ReactNode;
}) {
  return (
    <article className="legal stack">
      <h1>{title}</h1>
      <p className="muted">Version {version}</p>
      <p className="notice">
        <strong>Draft: requires attorney review.</strong> A lawyer has not approved this text. It
        must not be used with real customers until one has.
      </p>
      {children}
    </article>
  );
}
