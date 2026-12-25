import { isAuthError, isAuthRetryableFetchError } from '@supabase/supabase-js';

const words: Record<string, string> = {
  otp_expired: 'That code is wrong or has expired. Check it, or send a new one.',
  over_email_send_rate_limit: 'Too many codes sent. Wait a few minutes, then try again.',
  over_sms_send_rate_limit: 'Too many codes sent. Wait a minute, then try again.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
  email_address_invalid: 'That email doesn’t look right. Check it for a typo.',
  validation_failed: 'That doesn’t look right. Check it for a typo.',
  phone_exists: 'That number is already on another account.',
  user_banned: 'This account is closed. Contact support for help.',
};
const sentence = new Set([
  'Use a US mobile number.',
  'Too many codes. Try again later.',
  'Sign up with Apple, Google, or your email.',
]);

/** Database errors are plain objects, not Error instances. */
const messageOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';

/** True when the action needs a sign-in from the last few minutes. */
export const needsSignIn = (error: unknown) => messageOf(error) === 'sign_in_again';

/** What to tell someone when a request fails. */
export function explain(error: unknown): string {
  if (isAuthRetryableFetchError(error)) return 'No connection. Check your signal, then try again.';
  if (isAuthError(error)) {
    if (error.code && words[error.code]) return words[error.code] ?? '';
    if (sentence.has(error.message)) return error.message;
  }
  if (/network request failed|failed to fetch|load failed/i.test(messageOf(error))) {
    return 'No connection. Check your signal, then try again.';
  }
  return 'Something went wrong on our side. Try again in a moment.';
}
