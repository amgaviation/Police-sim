import { identity } from '@illdoit/shared';
import type { Metadata } from 'next';
import { place, siteKey } from '@/lib/backend';
import { settings } from '@/lib/settings';
import { DeleteForm } from './form';

export const metadata: Metadata = {
  title: 'Delete your account',
  description: `How to delete your ${identity.name} account and what happens to your data.`,
};

export default async function DeletePage() {
  const s = await settings();
  const days = s.number('deletion_wait_days');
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
        is still on its way to you, or a problem or a report about you is being sorted out, we
        finish that first. Our log of what staff did stays.
      </p>
      <p>
        If your account was suspended, or you owe us money, we also keep scrambled codes for{' '}
        {Math.round(s.number('ban_memory_days') / 365)} years, so we can recognize the same person
        coming back. The <a href="/privacy">privacy policy</a> says what they’re made from.
      </p>
      <p>
        If you have Pro, cancel it in the App Store or Google Play too. We can’t cancel it for you.
      </p>
      <DeleteForm siteKey={siteKey} place={place} days={days} />
    </>
  );
}
