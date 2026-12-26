/** Links that belong to the payment sheet are not screens of ours. */
export const redirectSystemPath = ({ path }: { path: string }) =>
  path.includes('stripe-redirect') ? null : path;
