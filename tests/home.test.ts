import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../lib/home.ts';

const day = (d: string) => new Date(`2026-${d}T12:00:00Z`);
const now = day('12-15');
const path = (progress: { chapterId: string; clears: Date[] }[]) => ({
  chapters: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  progress: progress.map(p => ({ ...p, skipped: false })),
  passed: [],
  timeZone: 'UTC',
});

test('a fresh subject starts at its first stage', () => {
  assert.deepEqual(summarize(path([]), now), { total: 3, started: 0, mastered: 0, testsPassed: 0, testTotal: 1, done: 0, steps: 4, refresh: 0, next: 'a' });
});

test('counts mastered and refresh stages, and points at the next one', () => {
  const s = summarize(path([
    { chapterId: 'a', clears: [day('12-01'), day('12-02'), day('12-03')] }, // mastered, recent
    { chapterId: 'b', clears: [day('09-01'), day('09-02'), day('09-03')] }, // mastered, 21+ days ago: refresh
  ]), now);
  assert.equal(s.mastered, 1);
  assert.equal(s.refresh, 1);
  assert.equal(s.next, 'c');
});

test('an empty subject has no next stage', () => {
  assert.deepEqual(summarize({ ...path([]), chapters: [] }, now), { total: 0, started: 0, mastered: 0, testsPassed: 0, testTotal: 1, done: 0, steps: 1, refresh: 0, next: null });
});

test('counts started stages', () => {
  assert.equal(summarize(path([{ chapterId: 'a', clears: [day('12-14')] }]), now).started, 1);
});
