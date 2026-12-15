import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cronAuthorized, isPushEndpoint, reminderText } from '../lib/remind.ts';

const base = { goalMinutes: 10, todayMs: 0, lastStudyDay: null, joinedDay: '2026-12-10', today: '2026-12-15' };

test('part done, fresh and away days pick the design texts', () => {
  assert.equal(reminderText({ ...base, todayMs: 6 * 60_000, lastStudyDay: '2026-12-15' }), '4 minutes to go today.');
  assert.equal(reminderText({ ...base, lastStudyDay: '2026-12-14' }), "10 minutes whenever you're ready.");
  assert.equal(reminderText({ ...base, lastStudyDay: '2026-12-12' }), 'Your garden is here when you are.');
  assert.equal(reminderText({ ...base, lastStudyDay: '2026-12-11' }), null); // 4 days
  assert.equal(reminderText({ ...base, lastStudyDay: '2026-12-01' }), 'Your garden is here when you are.'); // 14
  assert.equal(reminderText({ ...base, lastStudyDay: '2026-11-01' }), null);
});

test('goal met stays quiet', () => {
  assert.equal(reminderText({ ...base, todayMs: 10 * 60_000, lastStudyDay: '2026-12-15' }), null);
});

test('never studied counts from the join day', () => {
  assert.equal(reminderText({ ...base, joinedDay: '2026-12-14' }), "10 minutes whenever you're ready.");
  assert.equal(reminderText({ ...base, joinedDay: '2026-12-12' }), 'Your garden is here when you are.');
  assert.equal(reminderText({ ...base, joinedDay: '2026-12-15' }), "10 minutes whenever you're ready.");
});

test('push endpoints: https and known hosts only', () => {
  for (const ok of [
    'https://web.push.apple.com/abc',
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
  ]) assert.equal(isPushEndpoint(ok), true, ok);
  for (const bad of [
    'http://fcm.googleapis.com/x', 'https://evil.com/', 'https://fcm.googleapis.com.evil.com/',
    'https://evilpush.apple.com.evil.com/', 'https://notify.windows.com.evil.io/', 'https://user@fcm.googleapis.com/x',
    'https://localhost/', 'https://127.0.0.1/', 'https://fcm.googleapis.com:8443/x', 'not a url', '', null, 5,
    'https://xpush.apple.com/x',
  ]) assert.equal(isPushEndpoint(bad), false, String(bad));
});

test('the cron secret check', () => {
  assert.equal(cronAuthorized('Bearer s3cret', undefined), false);
  assert.equal(cronAuthorized('Bearer ', ''), false);
  assert.equal(cronAuthorized('Bearer s3cret', 's3cret'), true);
  assert.equal(cronAuthorized('Bearer wrong!', 's3cret'), false);
  assert.equal(cronAuthorized('Bearer s3cret-and-more', 's3cret'), false); // different length
  assert.equal(cronAuthorized('s3cret', 's3cret'), false);
  assert.equal(cronAuthorized(null, 's3cret'), false);
});
