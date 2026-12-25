import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';
import { settings } from '@/lib/settings';
import { Legal, share } from '@/ui/legal';

export const metadata: Metadata = { title: 'Worker agreement' };

export default async function WorkerAgreementPage() {
  const s = await settings();
  return (
    <Legal title="Worker agreement" version={s.text('work_terms_version')}>
      <p>
        This is on top of the <a href="/terms">terms of use</a>. You agree to it before you offer
        your first service.
      </p>
      <h2>1. You work for yourself</h2>
      <p>
        You’re an independent contractor, not an employee, partner, or agent of {identity.name}. You
        choose which jobs to take, when to work, what to charge, and how to do the work. You can
        work for anyone else, including our competitors. Saying no to a job has no effect on where
        you appear in search.
      </p>
      <h2>2. What’s yours to take care of</h2>
      <ul>
        <li>Your own tools, vehicle, insurance, and costs.</li>
        <li>Your own taxes. Our payment company sends the tax forms the law requires.</li>
        <li>
          Any license, permit, or registration your work needs where you do it. We check some
          licenses. That doesn’t replace your duty to have them.
        </li>
        <li>Doing the work safely, carefully, and as you agreed.</li>
      </ul>
      <p>
        We don’t provide insurance, workers’ compensation, or benefits. If you get hurt or damage
        something, that isn’t covered by us.
      </p>
      <h2>3. Checks</h2>
      <p>
        You need to pass an ID check before your first job, and a background check for work in homes
        and with pets. The company that runs the background check shows you its notice and asks for
        your permission separately. If something in a report could count against you, you get a copy
        and time to answer before a decision. We may ask you to show it’s still you, for example
        after you sign in on a new phone. Nobody else may work on your account.
      </p>
      <h2>4. What we keep</h2>
      <p>
        We keep {share(s.number('commission_bps'))} of the job price, or{' '}
        {share(s.number('commission_pro_bps'))} if you had Pro when the job was booked. You see your
        share before you take a job. Tips are all yours. A new rate never changes a job that’s
        already booked.
      </p>
      <h2>5. Getting paid</h2>
      <ul>
        <li>
          Your share is sent after the customer approves, or {s.number('auto_release_hours')} hours
          after you mark the job done.
        </li>
        <li>
          For your first {s.number('new_worker_jobs')} paid jobs, it waits{' '}
          {s.number('new_worker_hold_hours')} hours longer. After you change where you’re paid,
          payouts pause for {s.number('payout_change_hold_hours')} hours. Both guard against stolen
          accounts.
        </li>
        <li>
          If a customer is refunded, or their bank takes a payment back, your share of that money
          can be taken from what we owe you next. We show you why.
        </li>
      </ul>
      <h2>6. Customers</h2>
      <p>
        Use a customer’s address, access notes, and photos only to do the job. Don’t ask customers
        you met here to pay outside the app. Treat everyone fairly, whatever their race, color,
        religion, sex, sexual orientation, gender identity, national origin, age, or disability.
      </p>
      <h2>7. Leaving</h2>
      <p>
        You can stop at any time. Finish or cancel the jobs you’ve taken first. We can end this if
        you break it or put someone at risk, and we still pay you what you’ve earned.
      </p>
      <p>
        [For the attorney to review: worker classification in each launch state, city and state
        rules for app-based work, insurance, indemnity, and dispute terms.]
      </p>
    </Legal>
  );
}
