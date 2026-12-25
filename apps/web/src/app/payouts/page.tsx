import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';

const app = `${identity.scheme}://payouts`;

export const metadata: Metadata = { title: 'Back to the app', robots: { index: false } };

/** Where the payment service sends workers back to. It hands them straight to the app. */
export default function PayoutsPage() {
  return (
    <main>
      <meta httpEquiv="refresh" content={`0;url=${app}`} />
      <h1>You can go back to the app</h1>
      <p>We’ll check what you entered and show you there if anything is missing.</p>
      <p>
        <a href={app}>Open {identity.name}</a>
      </p>
    </main>
  );
}
