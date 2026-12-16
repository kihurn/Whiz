import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeIndex, attachFigures, chipKind, generatorText, CHIP_WORD, docStatus, pageTitle, pageTitles, pillLabel, readSource, whyFlagged } from '../lib/notes-view.ts';

test('page title is the first real line, running headers skipped', () => {
  assert.equal(pageTitle('Deep models\n• one', 2), 'Deep models');
  assert.equal(pageTitle('Course header\nTitle here\nbody', 3, ['Course header']), 'Title here');
  assert.equal(pageTitle('', 4), 'Page 4');
  assert.equal(pageTitle('•\n--\n', 5), 'Page 5');
});

test('long titles are cut on a word with an ellipsis', () => {
  const t = pageTitle('A very long slide title that keeps going well past sixty characters in a row', 1);
  assert.ok(t.length <= 60 && t.endsWith('…'));
  assert.equal(pillLabel('Short'), 'Short');
  assert.ok(pillLabel('Convolutional neural networks in depth').length <= 22);
});

test('titles ignore a header that repeats on most pages', () => {
  const texts = ['HEAD\nOne', 'HEAD\nTwo', 'HEAD\nThree', 'HEAD\nFour'];
  assert.deepEqual(pageTitles(texts), ['One', 'Two', 'Three', 'Four']);
});

test('chip: edited and ai win over quality, then the flag line', () => {
  assert.equal(chipKind('edited', 0.1), 'edited');
  assert.equal(chipKind('ai', 0.1), 'ai');
  assert.equal(chipKind('layer', 0.4), 'check');
  assert.equal(chipKind('ocr', 0.9), 'clean');
});

test('status: unread until every page is saved', () => {
  assert.equal(docStatus({ pages: 5, saved: 3, reviewed: true }), 'unread');
  assert.equal(docStatus({ pages: 5, saved: 5, reviewed: false }), 'review');
  assert.equal(docStatus({ pages: 5, saved: 5, reviewed: true }), 'reviewed');
});

test('active section is the last one above the line', () => {
  assert.equal(activeIndex([100, 400, 800], 50), 0);
  assert.equal(activeIndex([-300, 20, 800], 60), 1);
  assert.equal(activeIndex([], 60), 0);
});

test('a question source needs a section and a page', () => {
  assert.deepEqual(readSource({ sectionId: 'a', pageNumber: 3 }), { sectionId: 'a', pageNumber: 3 });
  assert.equal(readSource(undefined), null);
  assert.equal(readSource({ sectionId: '', pageNumber: 3 }), null);
  assert.equal(readSource({ sectionId: 'a', pageNumber: 0 }), null);
  assert.equal(readSource({ sectionId: 'a', pageNumber: 1.5 }), null);
});

test('a picture-like page with real measurements under its title is usable', () => {
  const page = { kind: 'picture', source: 'layer' };
  assert.ok(generatorText({ ...page, text: 'Brain Weight\n350g 1000g 1200-1400g' }));
  for (const text of ['Gyrus & Sulcus', 'Lecture 3\n12', 'Topic 2 in 10 days', 'Any\nquestions?']) assert.equal(generatorText({ ...page, text }), null, text);
});

test('a flagged title-only page says why', () => {
  assert.match(whyFlagged('Only a title'), /picture/);
});

test('pill titles skip a header repeated across pages, also on the cover page', () => {
  const H = 'ITS67204/ITS610504 PPIS Lecture 6 · Professional Ethics, Secure Software and Emerging Technologies';
  const texts = ['Ethics and security\nLecture 6', ...[2, 3, 4, 5].map(n => `Topic ${n}\nbody`)].map(t => `${H}\n${t}`);
  assert.deepEqual(pageTitles(texts), ['Ethics and security', 'Topic 2', 'Topic 3', 'Topic 4', 'Topic 5']);
});

test('chips say what to do for each kind', () => {
  assert.equal(chipKind('layer', 0.3, 'picture'), 'picture');
  assert.equal(chipKind('layer', 0.9, 'video'), 'video');
  assert.equal(chipKind('layer', 0.4, 'little-text'), 'little');
  assert.equal(chipKind('edited', 1, 'picture'), 'edited');
  assert.equal(CHIP_WORD.picture, 'Picture slide: add a note if it matters');
  assert.equal(CHIP_WORD.clean, 'Looks good');
});

test('generators never get a picture slide without the owner note', () => {
  assert.equal(generatorText({ text: 'Operation of CNN', source: 'layer', kind: 'picture' }), null);
  assert.equal(generatorText({ text: 'Demo', source: 'layer', kind: 'video' }), null);
  assert.equal(generatorText({ text: 'The CNN slides over the image.', source: 'edited', kind: 'picture' }), 'The CNN slides over the image.');
  assert.equal(generatorText({ text: '  ', source: 'edited', kind: 'picture' }), null);
  assert.equal(generatorText({ text: 'Lots of real words here, more than twelve of them in fact, so it counts as text.', source: 'layer', kind: 'clean' })?.startsWith('Lots'), true);
});

test('a picture goes with the first section written from its page', () => {
  const out = attachFigures([{ sourcePages: [1, 2] }, { sourcePages: [2, 3] }], [{ pageNo: 2 }, { pageNo: 3 }, { pageNo: 9 }]);
  assert.deepEqual(out.map(x => x.figures.map(f => f.pageNo)), [[2], [3]]);
});

