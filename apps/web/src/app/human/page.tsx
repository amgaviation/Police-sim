import type { Metadata } from 'next';
import { siteKey } from '@/lib/backend';
import { HumanForApp } from '@/ui/human';

export const metadata: Metadata = { title: 'A quick check', robots: { index: false } };

/** Opened by the app before it asks for a sign-in code. */
export default function HumanPage() {
  return (
    <main className="narrow">
      <HumanForApp siteKey={siteKey} />
    </main>
  );
}
