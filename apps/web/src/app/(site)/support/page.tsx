import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Help',
  description: `How to get help with ${identity.name}.`,
};

export default function SupportPage() {
  const write = `support@${identity.domain}`;
  return (
    <>
      <h1>Help</h1>
      <p>
        Write to <a href={`mailto:${write}`}>{write}</a>. Say what happened and which job it was
        about, and use the email you sign in with. Never send a card number or a sign-in code.
      </p>
      <h2>If someone is in danger</h2>
      <p>Call 911 first. In the app, a booked job has a Safety button that does this too.</p>
      <h2>Something went wrong with a job</h2>
      <p>
        Open the job in the app and tap “Report a problem”. You have three days after you approve
        it. If the worker hasn’t been paid yet, we hold the money while we look. The{' '}
        <a href="/cancellation">cancellation policy</a> says what comes back and when.
      </p>
      <h2>Someone broke the rules</h2>
      <p>
        You can report a person, a message, a photo, or a review right where you see it, and block
        anyone. A person reads every report.
      </p>
      <h2>Pro</h2>
      <p>
        You buy and cancel Pro in the App Store or Google Play. On an iPhone, open Settings, tap
        your name, then Subscriptions. On Android, open Google Play, tap your picture, then Payments
        and subscriptions.
      </p>
      <h2>Leave</h2>
      <p>
        <a href="/delete-account">Delete your account</a> here or in the app, under You, then Your
        account.
      </p>
    </>
  );
}
