import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missedIds } from '../lib/missed.ts';
import { studyDays } from '../lib/study-days.ts';

const at = (hour: number) => new Date(Date.UTC(2026, 0, 1, hour));

test('the newest answer decides, whatever the row order', () => {
  const rows = [
    { questionId: 'a', correct: true, at: at(5) },
    { questionId: 'a', correct: false, at: at(1) },
    { questionId: 'b', correct: false, at: at(2) },
    { questionId: 'b', correct: true, at: at(3) },
    { questionId: 'c', correct: false, at: at(4) },
  ];
  assert.deepEqual(missedIds(rows), ['c']);
});

test('missed questions come most recent first, and nothing is missed with no attempts', () => {
  assert.deepEqual(missedIds([
    { questionId: 'a', correct: false, at: at(1) },
    { questionId: 'b', correct: false, at: at(2) },
  ]), ['b', 'a']);
  assert.deepEqual(missedIds([]), []);
});

test('study days count the last 7 local days and a gap only changes the wording', () => {
  assert.deepEqual(studyDays([], '2026-03-10'), { week: 0, ever: false, gap: false });
  assert.deepEqual(studyDays(['2026-03-10', '2026-03-09', '2026-03-04'], '2026-03-10'), { week: 3, ever: true, gap: false });
  assert.deepEqual(studyDays(['2026-03-03', '2026-03-08'], '2026-03-10'), { week: 1, ever: true, gap: true });
  assert.equal(studyDays(['2026-03-09'], '2026-03-10').gap, false);
  assert.equal(studyDays(['2026-02-28', '2026-03-01'], '2026-03-01').week, 2); // month change
});
