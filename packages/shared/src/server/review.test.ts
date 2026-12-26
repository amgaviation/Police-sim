import { expect, it } from 'vitest';
import { isReviewer } from './review.ts';

const env = {
  REVIEW_SIGN_IN: 'review-hire@ours.com:493817, ana@gmail.com:111111, review@else.com:222222',
};
it('lets in only our own review accounts, with their own code, while it is switched on', () => {
  expect(isReviewer(env, 'ours.com', 'review-hire@ours.com', '493817')).toBe(true);
  expect(isReviewer(env, 'ours.com', 'review-hire@ours.com', '493818')).toBe(false);
  expect(isReviewer(env, 'ours.com', 'review-work@ours.com', '493817')).toBe(false);
  expect(isReviewer(env, 'ours.com', 'ana@gmail.com', '111111')).toBe(false);
  expect(isReviewer(env, 'ours.com', 'review@else.com', '222222')).toBe(false);
  expect(isReviewer({}, 'ours.com', 'review-hire@ours.com', '')).toBe(false);
});
