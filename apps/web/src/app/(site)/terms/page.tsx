import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';
import { settings } from '@/lib/settings';
import { dollars, Legal } from '@/ui/legal';

export const metadata: Metadata = { title: 'Terms of use' };

export default async function TermsPage() {
  const s = await settings();
  const fee = s.number('customer_fee_cents');
  return (
    <Legal title="Terms of use" version={s.text('terms_version')}>
      <h2>1. What {identity.name} is</h2>
      <p>
        {identity.name} is a place to find people for everyday jobs, and to find that work. Workers
        are independent. They set their own prices, choose their own jobs, and are not our employees
        or agents. We check them as described below, take payment, and help when something goes
        wrong. We don’t do the jobs or supervise them.
      </p>
      <h2>2. Who can use it</h2>
      <p>
        You must be 18 or older, in the United States, and able to make a contract. One account per
        person. Give your real name, and keep your email and phone number up to date. You’re
        responsible for what happens on your account, so tell us right away if someone else gets in.
      </p>
      <h2>3. Checks on workers, and their limits</h2>
      <ul>
        <li>Everyone who works here passes an ID check that confirms their age.</li>
        <li>
          Work inside homes and with pets also needs a background check by an outside company.
        </li>
        <li>
          Work that needs a state license is open only to workers whose license a person on our team
          looked up in the state’s records.
        </li>
      </ul>
      <p>
        A check is a look at records on one day. It can miss things and it can’t promise how anyone
        will behave. Use your own judgment about who you let into your home or work for.
      </p>
      <h2>4. Posting and booking</h2>
      <p>
        Describe the job truthfully, including anything that could make it dangerous. When you book,
        you and the worker make an agreement with each other for that job at the price shown. You
        see the full price, with every fee, before you book.{' '}
        {fee === 0
          ? 'We don’t add a fee to the customer’s price.'
          : `We add ${dollars(fee)} to the customer’s price.`}
      </p>
      <p>
        A repeating or weather plan books and charges visits by itself, at the price and limit you
        agreed to, until you pause or end it in the app. We tell you about every visit. If we ever
        offer a reward for inviting someone, the app shows the amount, the limits, and when it’s
        paid. [For the attorney to review: automatic-renewal notices and reward terms, by state.]
      </p>
      <h2>5. Paying</h2>
      <ul>
        <li>
          You save a card when you book. We may place a hold on it up to{' '}
          {s.number('authorize_ahead_hours')} hours before the job, and charge it when the work is
          marked done.
        </li>
        <li>
          After the worker marks the job done you have {s.number('auto_release_hours')} hours to
          approve it or report a problem. If you do neither, it’s approved for you and the worker is
          paid.
        </li>
        <li>
          Extra work costs more only if you approve the change in the app first. Tips are optional.
        </li>
        <li>
          Pay in the app. Paying a worker you met here outside it breaks these terms, and we can’t
          refund it or step in.
        </li>
        <li>
          {identity.name} is the seller of record on your card statement and passes the worker’s
          share on to them.
        </li>
      </ul>
      <h2>6. When something goes wrong</h2>
      <p>
        Talk to the other person first, in the app. If that doesn’t settle it, report a problem
        within {s.number('dispute_window_hours')} hours after the job is approved. A person on our
        team looks at the job, the photos, and the messages, and decides whether some or all of the
        money goes back. This doesn’t take away your rights with your card company or under the law.
        See also the <a href="/cancellation">cancellation policy</a>.
      </p>
      <h2>7. What isn’t allowed</h2>
      <ul>
        <li>
          Medical care, legal advice, weapons, drugs, sexual services, hazardous-material removal,
          and anything illegal.
        </li>
        <li>Threats, harassment, hate, discrimination, scams, and lying about who you are.</li>
        <li>Work that needs a license from someone who doesn’t have one.</li>
        <li>Fake reviews, reviews traded for money, and pressure to change a review.</li>
        <li>Collecting other members’ details, or copying the service with automated tools.</li>
      </ul>
      <h2>8. Reviews, messages, and photos</h2>
      <p>
        What you post is yours. You let us store it, show it to the people it’s meant for, and check
        it for safety. Reviews come only from finished jobs, and we don’t take one down for being
        negative. We remove what breaks these terms or the law.
      </p>
      <h2>9. Suspending and leaving</h2>
      <p>
        We may suspend an account that puts people at risk or breaks these terms. We tell you, and
        you can ask us to look again. You can <a href="/delete-account">delete your account</a> at
        any time once open jobs are settled.
      </p>
      <h2>10. Responsibility</h2>
      <p>
        The service is offered as it is. As far as the law allows, we aren’t responsible for what
        members do, for indirect losses, or for more than the amount paid through the app for the
        job the claim is about. Some states don’t allow these limits, so they may not apply to you.
        Nothing here limits responsibility that can’t be limited by law.
      </p>
      <h2>11. Disagreements with us</h2>
      <p>
        Write to us first and give us 30 days to put it right. [For the attorney to decide:
        governing law, courts or arbitration, and any class action terms.]
      </p>
      <h2>12. Changes</h2>
      <p>
        If we change these terms in a way that matters, the app asks you to agree again before your
        next post, booking, or job. Questions: support@{identity.domain}.
      </p>
    </Legal>
  );
}
