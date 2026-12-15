import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextQueue } from '../lib/train.ts';

test('Got it drops the card at the front', () => {
  assert.deepEqual(nextQueue(['a', 'b', 'c'], true), ['b', 'c']);
  assert.deepEqual(nextQueue(['a'], true), []);
});

test('Again sends the card to the end', () => {
  assert.deepEqual(nextQueue(['a', 'b', 'c'], false), ['b', 'c', 'a']);
  assert.deepEqual(nextQueue(['a'], false), ['a']);
});

test('an empty queue stays empty and the input is left alone', () => {
  assert.deepEqual(nextQueue([], false), []);
  const queue = ['a', 'b'];
  nextQueue(queue, false);
  assert.deepEqual(queue, ['a', 'b']);
});
