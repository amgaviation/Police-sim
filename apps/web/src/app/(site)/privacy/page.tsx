import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';
import { settings } from '@/lib/settings';
import { Legal } from '@/ui/legal';

export const metadata: Metadata = { title: 'Privacy policy' };

export default async function PrivacyPage() {
  const s = await settings();
  return (
    <Legal title="Privacy policy" version={s.text('terms_version')}>
      <p>
        We don’t sell your personal data, share it for advertising, or show ads. We collect what the
        service needs to work and to keep people safe.
      </p>
      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your account:</strong> name, email, phone number, and that you confirmed you’re 18
          or older.
        </li>
        <li>
          <strong>Jobs:</strong> what you ask for or offer, answers, times, prices, addresses,
          access notes, messages, photos, and reviews.
        </li>
        <li>
          <strong>Homes, vehicles, and pets:</strong> what you choose to save so posts fill
          themselves in. A worker sees only what goes into a job.
        </li>
        <li>
          <strong>Work:</strong> services, rates, area, hours, license numbers, and the miles and
          expenses you record.
        </li>
        <li>
          <strong>Payments:</strong> amounts, dates, and the last four digits and brand of a card.
          The full card number and bank details go straight to our payment company and never reach
          us.
        </li>
        <li>
          <strong>Checks:</strong> whether an ID or background check passed, and a short reason. The
          ID photos, the face scan, and the background report stay with the companies that run them.
        </li>
        <li>
          <strong>Your phone:</strong> an address for notifications if you turn them on, a proof
          that it runs our real app, and technical records that keep the service safe.
        </li>
      </ul>
      <p>
        If you work, you can choose to show a customer how far away you are while you’re on the way
        to their job. Your phone then sends us its location, also while the app is in the
        background. It stops when you start the job or tap stop, only that customer sees it on a
        map, and we delete it then. They see a pin only once you’re well away from where you set
        out. If you say you’ve arrived while your phone is miles away, our team gets a note of the
        distance. We never ask for location otherwise.
      </p>
      <p>
        We use your ZIP code or saved address to match nearby jobs. Location details are removed
        from photos and videos before anyone sees them.
      </p>
      <h2>Who sees what</h2>
      <ul>
        <li>
          Anyone can see a worker’s first name and last name, services, rates, general area, and
          reviews.
        </li>
        <li>
          An exact address is shown only to the worker booked for the job. Phone numbers and emails
          are never shown to other members.
        </li>
        <li>
          If you share a job, whoever has the link sees first names, the town, and its progress.
        </li>
        <li>
          Staff see names and what was reported while they do their work. Opening someone’s full
          record, or a job’s messages and photos, takes a reason. We write it down along with who
          looked.
        </li>
      </ul>
      <h2>Companies that work for us</h2>
      <p>They may use your data only to do this work for us:</p>
      <ul>
        <li>
          Stripe: payments, payouts, tax forms, and ID checks. The ID check includes a face scan.
        </li>
        <li>Checkr: background checks, after it shows you a notice and you agree.</li>
        <li>Supabase: our database, sign-in, and file storage.</li>
        <li>Amazon Web Services: automatic checks of photos for content we don’t allow.</li>
        <li>Twilio: text messages. Resend: email.</li>
        <li>Expo, Apple, and Google: notifications, app security, and store purchases.</li>
        <li>RevenueCat: Pro membership status.</li>
      </ul>
      <p>
        When you ask for a sign-in code, Cloudflare checks that a person is asking, from how your
        browser or phone behaves and its internet address. It isn’t used for ads.
      </p>
      <p>
        We also ask two public services. The US Census Bureau turns a job’s street address into a
        point on the map once a worker is on the way. The National Weather Service gives us the
        forecast for the middle of a ZIP code that has a weather plan. Neither learns who asked.
      </p>
      <p>
        We also share data when the law requires it, or to prevent serious harm. If we find child
        sexual abuse material we report it to the National Center for Missing &amp; Exploited
        Children.
      </p>
      <h2>Decisions made by software</h2>
      <p>
        Software looks at posts, messages, and photos for words and pictures we don’t allow. It can
        hold a post, warn you, or refuse a message. A person looks at held posts, disputes, and
        suspensions.
      </p>
      <h2>How long we keep it</h2>
      <p>
        While you have an account. When you delete it, we wait {s.number('deletion_wait_days')} days
        and until open jobs, payments, and reports about you are settled (
        {s.number('report_wait_days')} days at most for a report), then erase what identifies you
        and ask the companies above to do the same. We keep payment records without your name for as
        long as tax and accounting law requires. Companies that run checks and payments keep some
        records for the time the law sets for them. Our log of what staff did stays too, because it
        can’t be changed. [For the attorney to confirm: exact periods.]
      </p>
      <p>
        If you leave while suspended, or while you owe us money, we keep scrambled codes made from
        your name and birthday, and if you were suspended also from your email, phone number, and
        card. They can’t be turned back into those details. They let us recognize the same person
        coming back, and we delete them after {Math.round(s.number('ban_memory_days') / 365)} years.
        If you earned a reward for an invite, we keep such a code of your card for as long, so it’s
        earned once.
      </p>
      <h2>Your choices</h2>
      <ul>
        <li>Get a copy of your data in the app, under You, then Your account.</li>
        <li>Correct your name, email, phone number, and addresses in the app.</li>
        <li>
          <a href="/delete-account">Delete your account</a> in the app or on this site.
        </li>
        <li>Choose what to be notified about in the app, or turn it all off in your phone.</li>
      </ul>
      <p>
        Depending on your state you may have more rights, such as appealing our answer to a request.
        Write to privacy@{identity.domain}. We never treat you worse for using them. [For the
        attorney to complete: state-by-state notices, including those for face scans.]
      </p>
      <h2>Children</h2>
      <p>
        {identity.name} is only for adults. If we learn an account belongs to someone under 18, we
        close it.
      </p>
      <h2>Security and changes</h2>
      <p>
        Data is encrypted on its way and where it’s stored, and each member can reach only their
        own. No system is perfect, so if a breach affects you we tell you as the law requires. If
        this policy changes in a way that matters, the app shows you before you go on.
      </p>
    </Legal>
  );
}
