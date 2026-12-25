import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';

const app = `${identity.scheme}://work`;
export const metadata: Metadata = { title: 'Back to the app', robots: { index: false } };

/** Where the ID and background check companies send people back to. */
export default function CheckedPage() {
  return (
    <>
      <meta httpEquiv="refresh" content={`0;url=${app}`} />
      <h1>You can go back to the app</h1>
      <p>We’ll show you there how your check is going.</p>
      <p>
        <a href={app}>Open {identity.name}</a>
      </p>
    </>
  );
}
