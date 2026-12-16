import assert from 'node:assert/strict';
import test from 'node:test';
import { blockSizes, buildPath, unlocked, nextStage, passedTests } from '../lib/path.ts';

const ids = ['a', 'b', 'c', 'd'];
const open = (...args: Parameters<typeof unlocked>) => [...unlocked(...args)];

test('splits stages into blocks of at most five', () => {
  assert.deepEqual(blockSizes(3), [3]);
  assert.deepEqual(blockSizes(4), [2, 2]);
  assert.deepEqual(blockSizes(5), [3, 2]);
  assert.deepEqual(blockSizes(7), [4, 3]);
  assert.deepEqual(blockSizes(10), [5, 5]);
  assert.deepEqual(blockSizes(11), [4, 4, 3]);
  assert.deepEqual(blockSizes(12), [4, 4, 4]);
  for (let n = 1; n <= 40; n++) {
    const sizes = blockSizes(n);
    assert.equal(sizes.reduce((a, b) => a + b), n);
    assert.ok(sizes.every(size => size >= 1 && size <= 5));
  }
});

test('puts a test after every block but the last and a final at the end', () => {
  assert.deepEqual(buildPath(['a', 'b', 'c', 'd', 'e']), [
    { kind: 'stage', chapterId: 'a' },
    { kind: 'stage', chapterId: 'b' },
    { kind: 'stage', chapterId: 'c' },
    { kind: 'test', block: 0, chapterIds: ['a', 'b', 'c'] },
    { kind: 'stage', chapterId: 'd' },
    { kind: 'stage', chapterId: 'e' },
    { kind: 'final', chapterIds: ['a', 'b', 'c', 'd', 'e'] },
  ]);
  assert.deepEqual(buildPath(['a', 'b', 'c']).map(node => node.kind), ['stage', 'stage', 'stage', 'final']);
});

test('opens the first stage and each stage after a cleared one', () => {
  assert.deepEqual(open(ids, {}, []), ['a']);
  assert.deepEqual(open(ids, { a: 1 }, []), ['a', 'b']);
  assert.deepEqual(open(ids, { a: 0 }, []), ['a']);
});

test('opens a passed test and the stage after its last one', () => {
  assert.deepEqual(open(ids, {}, [['a', 'b']]), ['a', 'b', 'c']);
  assert.deepEqual(open(ids, {}, [['d', 'c']]), ['a', 'c', 'd']);
  assert.deepEqual(open(ids, {}, [ids]), ids);
  // A topic moved into the middle of an already passed block stays closed.
  assert.deepEqual(open(['a', 'x', 'b', 'c'], {}, [['a', 'b']]), ['a', 'b', 'c']);
});

test('skipping a stage opens only that stage', () => {
  assert.deepEqual(open(ids, {}, [], ['c']), ['a', 'c']);
});

test('keeps a cleared stage open after topics are reordered', () => {
  assert.deepEqual(open(['b', 'c', 'a', 'd'], { a: 1 }, []), ['b', 'a', 'd']);
});

test('numbers the tests of a 12-stage path', () => {
  const twelve = Array.from({ length: 12 }, (_, index) => `s${index + 1}`);
  assert.deepEqual(buildPath(twelve).filter(node => node.kind === 'test'), [
    { kind: 'test', block: 0, chapterIds: ['s1', 's2', 's3', 's4'] },
    { kind: 'test', block: 1, chapterIds: ['s5', 's6', 's7', 's8'] },
  ]);
});

test('opens a passed test saved in another order', () => {
  assert.deepEqual(open(ids, {}, [['b', 'a']]), ['a', 'b', 'c']);
});

const eight = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']; // tests after stage 4

test('a passed block test covers its block and the final covers all', () => {
  assert.deepEqual(passedTests(eight, [{ kind: 'test', block: 0 }]), [['a', 'b', 'c', 'd']]);
  assert.deepEqual(passedTests(eight, [{ kind: 'final', block: null }]), [eight]);
  // A block that no longer exists after the content changed is ignored.
  assert.deepEqual(passedTests(eight, [{ kind: 'test', block: 5 }]), []);
});

test('the next stage is the lowest open one with under two clears', () => {
  const open = new Set(['a', 'b', 'c', 'd']);
  const statuses = { a: 'mastered', b: 'refresh', c: 'getting-there', d: 'learning', e: 'not-started' } as const;
  assert.equal(nextStage(['a', 'b', 'c', 'd', 'e'], open, statuses), 'd');
});

test('with nothing new open, a refresh comes before a part-done stage', () => {
  const open = new Set(['a', 'b', 'c']);
  assert.equal(nextStage(['a', 'b', 'c'], open, { a: 'getting-there', b: 'refresh', c: 'mastered' }), 'b');
  assert.equal(nextStage(['a', 'b', 'c'], open, { a: 'getting-there', b: 'mastered', c: 'mastered' }), 'a');
  assert.equal(nextStage(['a'], open, { a: 'mastered' }), null);
});

import { pathProgress } from '../lib/path.ts';
test('pathProgress counts mastered stages and passed tests, final included', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const p = pathProgress(ids, 2, [{ kind: 'test', block: 0 }, { kind: 'test', block: 0 }]);
  assert.deepEqual(p, { testsPassed: 1, testTotal: 2, done: 3, refresh: 0, steps: 8 });
  assert.equal(pathProgress(ids, 6, [{ kind: 'test', block: 0 }, { kind: 'final', block: null }]).done, 8);
});
