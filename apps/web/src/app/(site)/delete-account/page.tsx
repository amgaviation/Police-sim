import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';
import { settings } from '@/lib/settings';
import { DeleteForm } from './form';

export const metadata: Metadata = {
  title: 'Delete your account',
  description: `How to delete your ${identity.name} account and what happens to your data.`,
};

export default async function DeletePage() {
  const days = (await settings()).number('deletion_wait_days');
  return (
    <>
      <h1>Delete your account</h1>
      <p>
        You can do this here, or in the app under You, then Your account. You have {days} days to
        change your mind.
      </p>
      <h2>What we erase</h2>
      <p>
        Your name, email, phone number, addresses, photos, messages, saved cards, and check results.
        Jobs you’ve posted come down right away.
      </p>
      <h2>What we keep</h2>
      <p>
        What the law and our payment records need: what each job cost, when it happened, and what
        was paid or refunded, without your name. Reviews you wrote stay, without your name. If money
        is still on its way to you, or a problem is being sorted out, we finish that first.
      </p>
      <p>
        If you have Pro, cancel it in the App Store or Google Play too. We can’t cancel it for you.
      </p>
      <DeleteForm />
    </>
  );
}
