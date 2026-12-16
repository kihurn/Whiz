import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lectureStatus } from '../lib/lecture-status.ts';
import type { NotesJob } from '../lib/notes-gen.ts';

const job = (status: string, pauseReason: string | null = null): NotesJob => ({ id: 'j', documentId: 'd', status, total: 4, done: 1, pauseReason, retryAfter: null });
const at = { read: true, ready: false, flagged: 0 };

test('a button only when a person is needed', () => {
  for (const reason of ['gpu_busy', 'engine_offline', 'unreachable', 'rate_limited', 'queue_busy']) {
    assert.equal(lectureStatus({ ...at, notes: job('paused', reason) }).action, undefined, reason);
  }
  for (const reason of ['approval_needed', 'auth', 'held']) assert.equal(lectureStatus({ ...at, notes: job('paused', reason) }).action?.label, 'Resume', reason);
  assert.equal(lectureStatus({ ...at, notes: job('failed') }).action?.label, 'Retry');
  assert.equal(lectureStatus({ ...at, notes: job('running') }).action, undefined);
});

test('one line, following the chain', () => {
  assert.equal(lectureStatus({ ...at, read: false }).text, 'Reading the pages.');
  assert.equal(lectureStatus({ ...at, notes: job('running') }).text, 'Writing notes: 1 of 4 parts done.');
  assert.equal(lectureStatus({ ...at, notes: job('done'), questions: job('queued') }).text, 'Writing questions: 1 of 4 parts done.');
  assert.deepEqual(lectureStatus({ ...at, flagged: 2, notes: job('done'), questions: job('done') }), { text: 'Ready. 2 pages to check.', busy: false });
  assert.equal(lectureStatus(at).text, 'No notes yet.');
});
