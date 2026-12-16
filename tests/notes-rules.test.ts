import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAP, MAX_FILE, checkUpload, cleanSubjectName, duplicateMessage, ownsPath, pathPrefix, stageTitle, storageMeter } from '../lib/notes-rules.ts';
import { parseRange } from '../lib/range.ts';

const MB = 1024 * 1024;

test('limits are 30 MB per file and 700 MB per app', () => {
  assert.equal(MAX_FILE, 30 * MB);
  assert.equal(CAP, 700 * MB);
});

test('checkUpload accepts a PDF inside both limits', () => {
  assert.deepEqual(checkUpload({ bytes: 5 * MB, type: 'application/pdf', used: 0 }), { ok: true });
  assert.deepEqual(checkUpload({ bytes: MAX_FILE, type: 'application/pdf', used: CAP - MAX_FILE }), { ok: true });
});

test('checkUpload rejects with the fixed copy', () => {
  const big = checkUpload({ bytes: MAX_FILE + 1, type: 'application/pdf', used: 0 });
  assert.deepEqual(big, { ok: false, code: 'too-big', message: 'Files can be up to 30 MB. In PowerPoint, choose Save as PDF, pick Minimum size, then add it again.' });
  const full = checkUpload({ bytes: 1 * MB, type: 'application/pdf', used: CAP });
  assert.deepEqual(full, { ok: false, code: 'full', message: 'Delete a lecture you no longer need to make room.' });
  assert.equal(checkUpload({ bytes: 2, type: 'application/pdf', used: CAP - 1 }).ok, false);
  assert.equal(checkUpload({ bytes: 1 * MB, type: 'image/png', used: 0 }).ok, false);
  assert.equal(checkUpload({ bytes: 0, type: 'application/pdf', used: 0 }).ok, false);
  assert.equal(checkUpload({ bytes: Number.NaN, type: 'application/pdf', used: 0 }).ok, false);
});

test('duplicate copy names the first stage', () => {
  assert.equal(duplicateMessage('Lecture 3'), 'This is the same file as “Lecture 3”, so we kept the first one.');
});

test('storageMeter has empty, normal, almost and full states', () => {
  assert.equal(storageMeter(0).state, 'empty');
  assert.equal(storageMeter(100 * MB).state, 'normal');
  assert.equal(storageMeter(0.8 * CAP).state, 'almost');
  assert.equal(storageMeter(CAP).state, 'full');
  assert.equal(storageMeter(CAP + 5).percent, 100);
  assert.deepEqual(storageMeter(350 * MB), { used: 350 * MB, cap: CAP, percent: 50, state: 'normal' });
});

test('ownsPath accepts only this user\'s own PDF path', () => {
  const p = pathPrefix('user-1');
  assert.equal(ownsPath(`${p}lecture.pdf`, 'user-1'), true);
  assert.equal(ownsPath(`${p}lecture-AbC123.pdf`, 'user-1'), true);
  assert.equal(ownsPath(`${pathPrefix('user-2')}lecture.pdf`, 'user-1'), false);
  assert.equal(ownsPath(`${p}../user-2/x.pdf`, 'user-1'), false);
  assert.equal(ownsPath(`${p}a/b.pdf`, 'user-1'), false);
  assert.equal(ownsPath(`${p}lecture.png`, 'user-1'), false);
  assert.equal(ownsPath(`${p}lecture.PDF`, 'user-1'), false);
  assert.equal(ownsPath('', 'user-1'), false);
  assert.equal(ownsPath(undefined, 'user-1'), false);
  assert.equal(ownsPath(`${p}x.pdf`, ''), false);
});

test('cleanSubjectName trims, collapses spaces and caps length', () => {
  assert.equal(cleanSubjectName('  Deep   Learning '), 'Deep Learning');
  assert.equal(cleanSubjectName(''), null);
  assert.equal(cleanSubjectName('   '), null);
  assert.equal(cleanSubjectName(42), null);
  assert.equal(cleanSubjectName('a\u0000b'), null);
  assert.equal(cleanSubjectName('x'.repeat(60)), 'x'.repeat(60));
  assert.equal(cleanSubjectName('x'.repeat(61)), null);
});

test('stageTitle comes from the file name', () => {
  assert.equal(stageTitle('Lecture 3- Deep Convolutional Models.pdf'), 'Lecture 3- Deep Convolutional Models');
  assert.equal(stageTitle('  a_b  .PDF '), 'a b');
  assert.equal(stageTitle('.pdf'), 'Lecture');
  assert.equal(stageTitle('x'.repeat(200) + '.pdf').length, 80);
});

test('stageTitle drops copy suffixes and turns underscores into spaces', () => {
  assert.equal(stageTitle('Lecture_6_Ethics_Secure_Software_Emerging_Tech (1).pdf'), 'Lecture 6 Ethics Secure Software Emerging Tech');
  assert.equal(stageTitle('Notes - Copy.pdf'), 'Notes');
  assert.equal(stageTitle('Notes - Copy (2).pdf'), 'Notes');
  assert.equal(stageTitle('Notes (copy).pdf'), 'Notes');
  assert.equal(stageTitle('Notes (1) (2).pdf'), 'Notes');
  assert.equal(stageTitle('Review (2024).pdf'), 'Review (2024)');
  assert.equal(stageTitle('Copy.pdf'), 'Lecture');
});

test('parseRange', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=0-5000', 1000), { start: 0, end: 999 });
  assert.deepEqual(parseRange('bytes=-5000', 1000), { start: 0, end: 999 });
  assert.equal(parseRange('bytes=1000-1001', 1000), 'unsatisfiable');
  assert.equal(parseRange('bytes=5-2', 1000), 'unsatisfiable');
  assert.equal(parseRange('bytes=-0', 1000), 'unsatisfiable');
  assert.equal(parseRange('bytes=0-1', 0), 'unsatisfiable');
  assert.equal(parseRange(null, 1000), null);
  assert.equal(parseRange('items=0-1', 1000), null);
  assert.equal(parseRange('bytes=abc', 1000), null);
  assert.equal(parseRange('bytes=0-1,5-6', 1000), null); // several ranges: serve the whole file
});
