import assert from 'node:assert/strict';
import test from 'node:test';
import { answeredKey, mergeSeenIds, readAnsweredIds, recordAnsweredId } from '../lib/quiz-answered.ts';

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

test('recordAnsweredId appends newly answered question IDs and moves repeated ones to the end', () => {
  const store = memoryStore();
  assert.deepEqual(readAnsweredIds(store, 'u1', 'c1'), []);
  recordAnsweredId(store, 'u1', 'c1', 'q1');
  recordAnsweredId(store, 'u1', 'c1', 'q2');
  recordAnsweredId(store, 'u1', 'c1', 'q1');
  assert.deepEqual(readAnsweredIds(store, 'u1', 'c1'), ['q2', 'q1']);
  assert.deepEqual(readAnsweredIds(store, 'u1', 'c2'), []);
});

test('handles corrupt or blocked storage safely', () => {
  const corrupt = memoryStore({ [answeredKey('u1', 'c1')]: '{bad json' });
  assert.deepEqual(readAnsweredIds(corrupt, 'u1', 'c1'), []);

  const blocked = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('blocked'); },
  };
  assert.deepEqual(readAnsweredIds(blocked, 'u1', 'c1'), []);
  assert.deepEqual(recordAnsweredId(blocked, 'u1', 'c1', 'q9'), ['q9']);
});

test('mergeSeenIds keeps latest sighting order with local answers after server seen', () => {
  assert.deepEqual(mergeSeenIds(['q1', 'q2', 'q3'], ['q2', 'q4']), ['q1', 'q3', 'q2', 'q4']);
});
