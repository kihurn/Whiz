import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOwnerEmail } from '../lib/owner.ts';

test('owner is in the generator list or is the seed owner', () => {
  assert.equal(isOwnerEmail('a@x.com', 'b@x.com, A@x.com', undefined), true);
  assert.equal(isOwnerEmail(' A@X.com ', undefined, 'a@x.com'), true);
  assert.equal(isOwnerEmail('a@x.com', 'b@x.com', 'c@x.com'), false);
});

test('nothing set means nobody is the owner', () => {
  assert.equal(isOwnerEmail('a@x.com', undefined, undefined), false);
  assert.equal(isOwnerEmail('a@x.com', '', ''), false);
  assert.equal(isOwnerEmail('', '', ''), false);
  assert.equal(isOwnerEmail('', ' ', ' '), false);
});

test('whole addresses only', () => {
  assert.equal(isOwnerEmail('a@x.co', 'a@x.com', 'a@x.com'), false);
});
