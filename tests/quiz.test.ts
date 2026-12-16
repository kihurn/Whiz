import assert from 'node:assert/strict';
import test from 'node:test';
import { openStages } from '../lib/path.ts';

test('open stages come from clears, skips and passed tests, as on the path', () => {
  const chapters = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  const open = openStages({ chapters, progress: [{ chapterId: 'c', clears: [], skipped: true }], passed: [] });
  assert.deepEqual([...open], ['a', 'c']);
  const later = openStages({ chapters, progress: [{ chapterId: 'a', clears: [new Date()], skipped: false }], passed: [] });
  assert.deepEqual([...later], ['a', 'b']);
  assert.equal(openStages({ chapters, progress: [], passed: [{ kind: 'final', covered: chapters.map(c => c.id) }] }).size, 4);
});
