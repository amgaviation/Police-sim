'use client';

export default function SiteError({ reset }: { reset: () => void }) {
  return (
    <>
      <h1>This page didn’t load</h1>
      <p>That’s on us. Try again in a minute.</p>
      <div className="buttons">
        <button className="main" onClick={reset}>
          Try again
        </button>
      </div>
    </>
  );
}
