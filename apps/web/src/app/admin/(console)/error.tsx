'use client';

export default function ConsoleError({ reset }: { reset: () => void }) {
  return (
    <div className="stack">
      <h1>This page didn’t load</h1>
      <p>The backend didn’t answer the way we expected.</p>
      <div className="buttons">
        <button className="main" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
