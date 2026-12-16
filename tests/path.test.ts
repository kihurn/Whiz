import assert from 'node:assert/strict';
import test from 'node:test';
import { blockSizes, buildPath, unlocked, nextStage, passedTests, coverage, recentActivityKey, stageIndexInChapter } from '../lib/path.ts';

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
  assert.deepEqual(buildPath(['a', 'b']).map(node => node.kind), ['stage', 'stage', 'final']);
});

test('one stage or none has no final and no tests', () => {
  assert.deepEqual(buildPath(['a']), [{ kind: 'stage', chapterId: 'a' }]);
  assert.deepEqual(buildPath([]), []);
  assert.deepEqual(pathProgress(['a'], 1, []), { testsPassed: 0, testTotal: 0, done: 1, refresh: 0, steps: 1 });
  assert.deepEqual(pathProgress([], 0, []), { testsPassed: 0, testTotal: 0, done: 0, refresh: 0, steps: 0 });
  assert.deepEqual(coverage(['a'], 'final', null), []);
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

test('a pass covers the stages it saved, nothing newer', () => {
  assert.deepEqual(passedTests(eight, [{ kind: 'test', covered: ['a', 'b', 'c', 'd'] }]), [['a', 'b', 'c', 'd']]);
  assert.deepEqual(passedTests(eight, [{ kind: 'final', covered: eight }]), [eight]);
  // Stages that no longer exist, and passes with nothing saved, are ignored.
  assert.deepEqual(passedTests(eight, [{ kind: 'test', covered: ['x', 'a'] }, { kind: 'test', covered: [] }]), [['a']]);
  const grown = [...eight, 'i', 'j'];
  assert.deepEqual(open(grown, {}, passedTests(grown, [{ kind: 'final', covered: eight }])), eight.concat('i').sort());
});

test('the next stage is the lowest open one with under two clears', () => {
  const open = new Set(['a', 'b', 'c', 'd']);
  const statuses = { a: 'mastered', b: 'refresh', c: 'getting-there', d: 'learning', e: 'not-started' } as const;
  assert.equal(nextStage(['a', 'b', 'c', 'd', 'e'], open, statuses), 'd');
});

test('with nothing new open, a refresh comes before a part-done stage, and picks the latest stage', () => {
  const open = new Set(['a', 'b', 'c', 'd']);
  assert.equal(nextStage(['a', 'b', 'c'], new Set(['a', 'b', 'c']), { a: 'getting-there', b: 'refresh', c: 'mastered' }), 'b');
  assert.equal(nextStage(['a', 'b', 'c'], new Set(['a', 'b', 'c']), { a: 'getting-there', b: 'mastered', c: 'mastered' }), 'a');
  assert.equal(nextStage(['a'], new Set(['a']), { a: 'mastered' }), null);
  assert.equal(nextStage(['a', 'b', 'c', 'd'], open, { a: 'getting-there', b: 'getting-there', c: 'getting-there', d: 'getting-there' }), 'd');
  assert.equal(nextStage(['a', 'b', 'c', 'd'], open, { a: 'getting-there', b: 'not-started', c: 'getting-there', d: 'not-started' }), 'd');
});

test('recentActivityKey picks the newest session or clear timestamp that still exists on the path', () => {
  const nodes = buildPath(['a', 'b', 'c', 'd']);
  assert.equal(
    recentActivityKey(
      nodes,
      [
        { chapterId: 'a', clears: [new Date('2026-12-16T01:00:00Z')] },
        { chapterId: 'c', clears: [new Date('2026-12-16T03:00:00Z')] },
      ],
      [
        { kind: 'stage', chapterId: 'deleted', block: null, at: new Date('2026-12-16T05:00:00Z') },
        { kind: 'test', chapterId: null, block: 0, at: new Date('2026-12-16T04:00:00Z') },
      ],
    ),
    'test-0',
  );
  assert.equal(
    recentActivityKey(
      nodes,
      [
        { chapterId: 'a', clears: [new Date('2026-12-16T01:00:00Z')] },
        { chapterId: 'c', clears: [new Date('2026-12-16T03:00:00Z')] },
      ],
    ),
    'c',
  );
  assert.equal(recentActivityKey(nodes, []), null);
});

import { pathProgress } from '../lib/path.ts';
const six = ['a', 'b', 'c', 'd', 'e', 'f'];
const pass = (kind: 'test' | 'final', covered: string[]) => ({ kind, covered });

test('pathProgress counts mastered stages and passed tests, final included', () => {
  const t0 = pass('test', ['a', 'b', 'c']);
  assert.deepEqual(pathProgress(six, 2, [t0, t0]), { testsPassed: 1, testTotal: 2, done: 3, refresh: 0, steps: 8 });
  assert.equal(pathProgress(six, 6, [t0, pass('final', six)]).done, 8);
  assert.equal(pathProgress(six, 6, [pass('final', [...six].reverse())]).testsPassed, 1); // order does not matter
});

test('adding lectures reshuffles blocks: old passes are not inherited and the final is pending again', () => {
  const t0 = pass('test', ['a', 'b', 'c']);
  const f = pass('final', six);
  const seven = [...six, 'g']; // blocks 4 + 3
  assert.deepEqual(buildPath(seven).filter(n => n.kind === 'test'), [{ kind: 'test', block: 0, chapterIds: ['a', 'b', 'c', 'd'] }]);
  assert.equal(pathProgress(seven, 0, [t0, f]).testsPassed, 0);
  assert.equal(pathProgress(six, 0, [t0, f]).testsPassed, 2);
  // Same blocks after an add keep their pass: 10 stages split 5 + 5, 11 split 4 + 4 + 3 does not.
  const ten = Array.from({ length: 10 }, (_, i) => `s${i}`);
  const early = pass('test', ten.slice(0, 5));
  assert.equal(pathProgress(ten, 0, [early]).testsPassed, 1);
  assert.equal(pathProgress([...ten, 's10'], 0, [early]).testsPassed, 0);
  // A stage added at the end of a smaller path: block 0 is unchanged only if its stages are.
  assert.equal(pathProgress([...six, 'g', 'h'], 0, [pass('test', ['a', 'b', 'c', 'd'])]).testsPassed, 1);
});

test('a test pass never counts as the final or the other way round', () => {
  assert.equal(pathProgress(['a', 'b'], 0, [pass('test', ['a', 'b'])]).testsPassed, 0);
  assert.equal(pathProgress(six, 0, [pass('final', ['a', 'b', 'c'])]).testsPassed, 0);
});

test('coverage is what the migration backfills', () => {
  assert.deepEqual(coverage(eight, 'test', 0), ['a', 'b', 'c', 'd']);
  assert.deepEqual(coverage(eight, 'test', 1), []); // the last block has no test
  assert.deepEqual(coverage(eight, 'final', null), eight);
  assert.deepEqual(coverage(['a'], 'final', null), []);
});

test('named chapter units place a milestone test after each chapter with 2+ stages', () => {
  const chapters = [
    { id: 'c1', title: 'Part 1', unitTitle: 'Chapter 1: Foundations' },
    { id: 'c2', title: 'Part 2', unitTitle: 'Chapter 1: Foundations' },
    { id: 'c3', title: 'Solo', unitTitle: 'Chapter 2: Cortex' },
    { id: 'c4', title: 'Sensory A', unitTitle: 'Chapter 3: Senses' },
    { id: 'c5', title: 'Sensory B', unitTitle: 'Chapter 3: Senses' },
  ];
  assert.deepEqual(buildPath(chapters), [
    { kind: 'stage', chapterId: 'c1' },
    { kind: 'stage', chapterId: 'c2' },
    { kind: 'test', block: 0, chapterIds: ['c1', 'c2'], title: 'Chapter 1: Foundations' },
    { kind: 'stage', chapterId: 'c3' },
    { kind: 'stage', chapterId: 'c4' },
    { kind: 'stage', chapterId: 'c5' },
    { kind: 'test', block: 1, chapterIds: ['c4', 'c5'], title: 'Chapter 3: Senses' },
    { kind: 'final', chapterIds: ['c1', 'c2', 'c3', 'c4', 'c5'] },
  ]);
  assert.equal(pathProgress(chapters, 0, [pass('test', ['c1', 'c2'])]).testsPassed, 1);
  assert.equal(pathProgress(chapters, 0, []).testTotal, 3);
  assert.equal(stageIndexInChapter(chapters, 'c1'), 0);
  assert.equal(stageIndexInChapter(chapters, 'c2'), 1);
  assert.equal(stageIndexInChapter(chapters, 'c3'), 0);
  assert.equal(stageIndexInChapter(chapters, 'c4'), 0);
  assert.equal(stageIndexInChapter(chapters, 'c5'), 1);
  assert.equal(stageIndexInChapter(chapters, 'missing'), 0);
});
