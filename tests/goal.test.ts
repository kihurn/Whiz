import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeMs, daysBetween, localDay, minutesLeft, reminder } from '../lib/goal.ts';

test('active time caps each item and ignores bad values', () => {
  assert.equal(activeMs([5_000, 600_000, -1, NaN, Infinity]), 5_000 + 90_000 + 90_000);
  assert.equal(activeMs([]), 0);
});

test('minutes left rounds up and stops at zero', () => {
  assert.equal(minutesLeft(10, 0), 10);
  assert.equal(minutesLeft(10, 6 * 60_000 + 1), 4);
  assert.equal(minutesLeft(10, 11 * 60_000), 0);
});

test('the day follows the learner time zone', () => {
  const at = new Date('2026-12-14T17:00:00Z');
  assert.equal(localDay(at, 'Asia/Kuala_Lumpur'), '2026-12-15');
  assert.equal(localDay(at, 'UTC'), '2026-12-14');
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
});

test('reminder text for each situation', () => {
  assert.equal(reminder(10, 10 * 60_000, 0), null);
  assert.equal(reminder(10, 9 * 60_000, 0), '1 minute to go today.');
  assert.equal(reminder(20, 0, 1), "20 minutes whenever you're ready.");
  assert.equal(reminder(10, 0, 3), 'Your garden is here when you are.');
  assert.equal(reminder(10, 0, 4), null);
  assert.equal(reminder(10, 0, 14), 'Your garden is here when you are.');
  assert.equal(reminder(10, 0, 15), null);
});
