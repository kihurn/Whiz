import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPage } from '../lib/note-quality.ts';
import { FLAG_BELOW, OCR_MAX, cleanPages, cleanScan, describePage, isFlagged, itemsToText, ocrPlan, pickBest, readingLabel, summary } from '../lib/notes-read.ts';
import { REJECT_CHIP, checkFile, codeForMessage, uploadPath, uploadReducer, type UploadState } from '../lib/upload-flow.ts';
import { ownsPath } from '../lib/notes-rules.ts';

const prose = 'Neural networks learn features from data. Each layer builds on the one before it, so early layers find edges and later layers find shapes.';

test('itemsToText joins by line ends and squeezes padding', () => {
  const t = itemsToText([{ str: 'High-   Level' }, { str: ' idea', hasEOL: true }, { str: '' , hasEOL: true }, {}, { str: '•   second', hasEOL: true }]);
  assert.equal(t, 'High- Level idea\n• second');
});

test('flag threshold matches what checkPage gives', () => {
  assert.equal(isFlagged(checkPage(prose).quality), false);
  assert.equal(isFlagged(checkPage('Title only').quality), true);
  assert.equal(isFlagged(checkPage('').quality), true);
  assert.ok(FLAG_BELOW > 0.45 && FLAG_BELOW <= 0.6);
});

test('ocrPlan lists flagged pages in order and respects the cap', () => {
  const checks = Array.from({ length: 50 }, (_, i) => checkPage(i % 2 ? prose : 'Title'));
  const plan = ocrPlan(checks);
  assert.equal(plan.length, OCR_MAX);
  assert.deepEqual(plan.slice(0, 3), [1, 3, 5]);
  assert.deepEqual(ocrPlan(checks, 2), [1, 3]);
});

test('pickBest keeps the layer unless OCR reads better, and caps by confidence', () => {
  const layer = { text: 'Title', source: 'layer' as const, quality: 0.3 };
  assert.equal(pickBest(layer, prose, 90).source, 'ocr');
  assert.equal(pickBest(layer, prose, 90).quality, 0.9 > checkPage(prose).quality ? checkPage(prose).quality : 0.9);
  assert.equal(pickBest(layer, prose, 20).quality, 0.2 > 0.3 ? 0.2 : 0.3); // 0.2 is not better, layer stays
  assert.equal(pickBest(layer, prose, 20), layer);
  assert.equal(pickBest(layer, '', 99), layer);
  // noisy OCR (still flagged) does not replace a title, but does fill a blank page
  assert.equal(pickBest(layer, 'RRBEEEGHE Input 7x7x3 Filter WO', 95), layer);
  assert.equal(pickBest({ text: '', source: 'layer', quality: 0.1 }, 'Input Filter 7x7x3', 90).source, 'ocr');
});

test('labels', () => {
  assert.equal(readingLabel(12, 43), 'Reading page 12 of 43');
  assert.match(readingLabel(14, 43, true), /closer look at page 14 of 43/);
  assert.equal(summary(25, 0), 'Read all 25 pages.');
  assert.equal(summary(43, 1), 'Read 43 pages. 1 page needs a check.');
  assert.equal(summary(43, 12), 'Read 43 pages. 12 pages need a check.');
});

test('cleanPages validates every field', () => {
  const ok = { pageNo: 2, text: 'a\u0000b', source: 'layer', quality: 0.8 };
  assert.deepEqual(cleanPages([ok], 5), [{ pageNo: 2, text: 'ab', source: 'layer', quality: 0.8, kind: 'picture', links: [] }]);
  for (const bad of [
    { ...ok, pageNo: 0 }, { ...ok, pageNo: 6 }, { ...ok, pageNo: 1.5 }, { ...ok, source: 'ai' }, { ...ok, source: 'edited' },
    { ...ok, quality: 1.1 }, { ...ok, quality: -0.1 }, { ...ok, quality: Number.NaN }, { ...ok, text: 5 }, { ...ok, text: 'x'.repeat(20001) }, null,
  ]) assert.equal(cleanPages([bad], 5), null);
  assert.equal(cleanPages([], 5), null);
  assert.equal(cleanPages('x', 5), null);
  assert.equal(cleanPages([ok, ok], 5), null); // same page twice
  assert.equal(cleanPages(Array.from({ length: 51 }, (_, i) => ({ ...ok, pageNo: i + 1 })), 99), null);
});

test('checkFile uses the fixed copy and tolerates a missing type', () => {
  const MB = 1024 * 1024;
  assert.equal(checkFile({ name: 'a.pdf', type: '', size: MB }, 0).ok, true);
  assert.equal(checkFile({ name: 'a.docx', type: '', size: MB }, 0).ok, false);
  const big = checkFile({ name: 'a.pdf', type: 'application/pdf', size: 31 * MB }, 0);
  assert.equal(big.ok === false && big.code, 'too-big');
  assert.equal(checkFile({ name: 'a.pdf', type: 'application/pdf', size: 2 * MB }, 699 * MB).ok, false);
});

test('uploadPath passes the server rule', () => {
  for (const n of ['Lecture 3- Deep Convolutional Models.pdf', 'a/b\\c.pdf', '..pdf', '日本語.PDF', 'x'.repeat(200) + '.pdf', '.pdf'])
    assert.equal(ownsPath(uploadPath('notes/u1/', n), 'u1'), true, n);
});

test('upload reducer follows one file through', () => {
  let s: UploadState = { phase: 'idle' };
  s = uploadReducer(s, { type: 'progress', percent: 50 });
  assert.equal(s.phase, 'idle');
  s = uploadReducer(s, { type: 'pick', name: 'a.pdf' });
  s = uploadReducer(s, { type: 'upload' });
  s = uploadReducer(s, { type: 'progress', percent: 40.4 });
  s = uploadReducer(s, { type: 'progress', percent: 10 });
  assert.deepEqual(s, { phase: 'uploading', name: 'a.pdf', percent: 40 });
  s = uploadReducer(s, { type: 'saving' });
  s = uploadReducer(s, { type: 'rejected', code: 'duplicate', message: 'm' });
  assert.equal(s.phase, 'rejected');
  assert.equal(uploadReducer(s, { type: 'progress', percent: 90 }), s);
  assert.deepEqual(uploadReducer(s, { type: 'reset' }), { phase: 'idle' });
});

test('server messages map to chips', () => {
  assert.equal(codeForMessage('This is the same file as “X”, so we kept the first one.'), 'duplicate');
  assert.equal(codeForMessage('Something went wrong.'), null);
  assert.equal(REJECT_CHIP['too-big'], 'Over the 30 MB limit');
});

test('describePage: picture, video, little text, clean, with links', () => {
  assert.equal(describePage('Operation of CNN', []).kind, 'picture');
  assert.equal(describePage('', []).kind, 'picture');
  assert.equal(describePage('Training\nForward Path\nConv Dense\nX Y\nOutput\nPoints', []).kind, 'little-text');
  const long = 'Convolutional neural networks are a category of neural networks that have proven very effective in image recognition and object detection tasks.';
  assert.equal(describePage(long, []).kind, 'clean');
  const v = describePage('Demo\nWatch the demo', ['https://youtu.be/abc123', 'javascript:alert(1)']);
  assert.equal(v.kind, 'video'); // a video link wins over a title-only page
  assert.deepEqual(v.links, [{ url: 'https://youtu.be/abc123', host: 'youtu.be', video: true }]);
  assert.equal(describePage(long + ' see https://example.com/notes.', []).links[0].video, false);
});

test('cleanPages ignores kind and links from the browser, keeps only safe urls', () => {
  const r = cleanPages([{ pageNo: 1, text: 'Title', source: 'layer', quality: 0.3, kind: 'clean', links: [{ url: 'x', video: false }], urls: ['https://vimeo.com/1', 'file:///c:/x'] }], 3)!;
  assert.equal(r[0].kind, 'video');
  assert.deepEqual(r[0].links.map(l => l.url), ['https://vimeo.com/1']);
});

test('cleanScan classifies from the layer, but from the read text for OCR pages, and checks pages', () => {
  const kept = new Map([[2, 'A long enough line of read text that clearly has more than twelve real words in it for the check to pass fine.']]);
  const r = cleanScan([{ pageNo: 1, text: 'Title', urls: [] }, { pageNo: 2, text: '', urls: [] }], 3, kept)!;
  assert.deepEqual(r.map(p => p.kind), ['picture', 'clean']);
  for (const bad of [[{ pageNo: 4, text: '' }], [{ pageNo: 1, text: 5 }], [], 'x']) assert.equal(cleanScan(bad, 3), null);
});
