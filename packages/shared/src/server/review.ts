/**
 * The stores' reviewers cannot read our demo accounts' email, so those accounts take a fixed code while an app is in review.
 * REVIEW_SIGN_IN is "someone@our-domain:123456", with commas between. Unset, which is the usual state, nobody gets in this way.
 */
export function isReviewer(
  env: Readonly<Record<string, string | undefined>>,
  domain: string,
  email: string,
  code: string,
): boolean {
  const known = (env['REVIEW_SIGN_IN'] ?? '')
    .split(',')
    .map((pair) => pair.trim().split(':'))
    .find(([address]) => address === email.toLowerCase());
  // Only addresses that are ours, so a slip in the setting never opens a member's account.
  if (
    !known?.[1] ||
    !/^review[\w.-]*@/.test(email) ||
    !email.toLowerCase().endsWith(`@${domain}`)
  ) {
    return false;
  }
  return /^\d{6}$/.test(known[1]) && known[1] === code;
}
