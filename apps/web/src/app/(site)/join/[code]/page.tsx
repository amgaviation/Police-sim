import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

export const metadata: Metadata = { title: 'You’re invited', robots: { index: false } };

/** Where an invite link lands when the app isn’t on this phone yet. */
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 8) notFound();
  return (
    <>
      <h1>A neighbor invited you</h1>
      <p>
        {identity.name} is where people nearby get everyday jobs done, from taking the bins out to
        fixing a car. Get the app, join, and enter this code under You, then Bring a neighbor.
      </p>
      <p className="code">
        {code.slice(0, 4)}-{code.slice(4)}
      </p>
      <p>
        <a href={`${identity.scheme}://join/${code}`}>I already have the app</a>
      </p>
    </>
  );
}
