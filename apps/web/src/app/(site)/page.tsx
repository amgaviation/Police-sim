import { identity } from '@illdoit/shared';

export default function HomePage() {
  return (
    <>
      <h1>Someone nearby will do it.</h1>
      <p>
        Take the bins out, mow the lawn, fix the sink, walk the dog. Say what you need and what it’s
        worth to you. People close by raise a hand.
      </p>
      <h2>Need a hand?</h2>
      <p>
        Post a job in under a minute, or book someone whose reviews you like. You see the full price
        before you book, and the worker is paid after you’ve said it’s done.
      </p>
      <h2>Have a hand to lend?</h2>
      <p>
        Pick what you’re good at, set your own prices, and choose your own hours. {identity.name}{' '}
        checks everyone’s ID before their first job.
      </p>
    </>
  );
}
