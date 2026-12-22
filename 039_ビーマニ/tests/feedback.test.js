import test from 'node:test';
import assert from 'node:assert/strict';
import { readFreeKeys, feedbackAlpha } from '../player/feedback.js';

test('new player and implicit legacy OFF default to ON', () => {
  for (const value of [null, 'on', 'invalid']) assert.equal(readFreeKeys({getItem: () => value}), true);
  assert.equal(readFreeKeys({getItem() { throw Error('disabled storage'); }}), true);
});
test('explicit Web OFF survives a reload', () => {
  assert.equal(readFreeKeys({getItem: key => key === 'ral.freeKeys' ? 'off' : null}), false);
});
test('judgment stays clear for 140 ms then fades out by 420 ms', () => {
  assert.deepEqual([0, 140, 280, 420, 999].map(feedbackAlpha), [1, 1, .5, 0, 0]);
});
