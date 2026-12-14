import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedEmail, validTimeZone } from '../lib/allow.ts';

test('unset or empty list denies', () => {
  assert.equal(isAllowedEmail('a@x.com', undefined), false);
  assert.equal(isAllowedEmail('a@x.com', ''), false);
  assert.equal(isAllowedEmail('', 'a@x.com,,'), false);
  assert.equal(isAllowedEmail('  ', ' , '), false);
});

test('matches ignoring case and spaces, whole addresses only', () => {
  assert.equal(isAllowedEmail(' A@X.com ', 'b@x.com, a@x.COM '), true);
  assert.equal(isAllowedEmail('a@x.co', 'a@x.com'), false);
});

test('time zone must be a named zone Intl accepts', () => {
  assert.equal(validTimeZone('Asia/Kuala_Lumpur'), 'Asia/Kuala_Lumpur');
  assert.equal(validTimeZone('Mars/Base'), null);
  assert.equal(validTimeZone('+08:00'), null); // Postgres reads offsets with the sign flipped
  assert.equal(validTimeZone(''), null);
  assert.equal(validTimeZone(null), null);
});
