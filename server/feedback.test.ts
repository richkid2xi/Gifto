import assert from 'node:assert/strict';
import test from 'node:test';
import { giftFeedbackInput } from './feedback';

test('accepts a bounded thank-you, supported reaction, or rating', () => {
  assert.equal(giftFeedbackInput.safeParse({ message: 'Thank you!' }).success, true);
  assert.equal(giftFeedbackInput.safeParse({ reaction: '🙏' }).success, true);
  assert.equal(giftFeedbackInput.safeParse({ rating: 5 }).success, true);
  assert.equal(giftFeedbackInput.safeParse({ message: 'x'.repeat(141) }).success, false);
  assert.equal(giftFeedbackInput.safeParse({ rating: 6 }).success, false);
  assert.equal(giftFeedbackInput.safeParse({ reaction: '🔥' }).success, false);
  assert.equal(giftFeedbackInput.safeParse({ message: ' ' }).success, false);
});
