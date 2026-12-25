import type { Metadata } from 'next';
import { settings } from '@/lib/settings';
import { dollars, Legal, share } from '@/ui/legal';

export const metadata: Metadata = { title: 'Cancellation policy' };

export default async function CancellationPage() {
  const s = await settings();
  const late = s.number('late_cancel_fee_bps');
  const missed = s.number('no_show_fee_bps');
  const most = dollars(s.number('cancel_fee_max_cents'));
  return (
    <Legal title="Cancellation policy" version={s.text('terms_version')}>
      <h2>If you’re the customer</h2>
      <ul>
        <li>Taking down a job nobody is booked for is free.</li>
        <li>
          Cancelling a booking is free more than {s.number('late_cancel_hours')} hours before the
          start.
        </li>
        <li>
          {late === 0
            ? 'Cancelling later than that is free too, for now. Please do it only when you have to.'
            : `Cancelling later than that costs ${share(late)} of the price, and never more than ${most}. All of it goes to the worker.`}
        </li>
        <li>
          {missed === 0
            ? 'If you aren’t there when the worker arrives, there’s no charge for now, but it’s recorded.'
            : `If you aren’t there within ${s.number('no_show_minutes')} minutes of the start, it costs ${share(missed)} of the price, and never more than ${most}. All of it goes to the worker.`}
        </li>
        <li>Once work has started you can’t cancel. Report a problem instead.</li>
      </ul>
      <p>
        A repeating or weather plan books each visit by itself. You can cancel a visit free for{' '}
        {s.number('visit_skip_hours')} hours after it’s booked, however close it is, unless the
        worker has already set out. If we call off a weather visit because the forecast dropped, you
        pay nothing. Ending a plan doesn’t cancel visits that are already booked.
      </p>
      <p>
        The app shows what cancelling costs before you confirm. If there’s a hold on your card, we
        release it. Your bank decides how fast it disappears.
      </p>
      <h2>If you’re the worker</h2>
      <ul>
        <li>
          Cancel as early as you can. The customer pays nothing, and a job they posted goes back up
          for others.
        </li>
        <li>
          If the customer isn’t there {s.number('no_show_minutes')} minutes after the start, you can
          report it and leave.
        </li>
        <li>
          Dropping several jobs after seeing the address turns off instant booking for a while.
        </li>
      </ul>
      <h2>Refunds</h2>
      <p>
        If the work wasn’t done, or wasn’t what you agreed, report a problem within{' '}
        {s.number('dispute_window_hours')} hours after the job is approved. We may give back some or
        all of the price. Refunds go to the card you paid with, usually within 5 to 10 business
        days.
      </p>
      <h2>Pro membership</h2>
      <p>
        Pro is sold by the App Store and Google Play. Cancel it there. Their refund rules apply.
      </p>
    </Legal>
  );
}
