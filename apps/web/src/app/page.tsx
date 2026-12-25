import { identity } from '@illdoit/shared';

export default function HomePage() {
  return (
    <main>
      <h1>{identity.name}</h1>
      <p>Get everyday jobs done by people nearby.</p>
    </main>
  );
}
