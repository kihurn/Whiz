import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachDocumentVisuals, attachFigures, chipKind, generatorText, CHIP_WORD, readSource, whyFlagged } from '../lib/notes-view.ts';

test('chip: edited and ai win over quality, then the flag line', () => {
  assert.equal(chipKind('edited', 0.1), 'edited');
  assert.equal(chipKind('ai', 0.1), 'ai');
  assert.equal(chipKind('layer', 0.4), 'check');
  assert.equal(chipKind('ocr', 0.9), 'clean');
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

test('attachDocumentVisuals bridges diagrams, picture slides and videos across section gaps', () => {
  const sections = [{ sourcePages: [4] }, { sourcePages: [9] }];
  const figures = [{ pageNo: 1 }, { pageNo: 6 }, { pageNo: 10 }];
  const pages = [
    { pageNo: 5, kind: 'video', links: [{ url: 'https://youtu.be/abc', host: 'youtu.be', video: true }] },
    { pageNo: 6, kind: 'picture', links: [] },
    { pageNo: 7, kind: 'picture', links: [] },
  ];
  const out = attachDocumentVisuals(sections, figures, pages);
  assert.deepEqual(out[0].figures.map(f => f.pageNo), [6]);
  assert.deepEqual(out[0].visualPages, [7]);
  assert.deepEqual(out[0].relatedPages, [4, 5, 6, 7]);
  assert.deepEqual(out[0].videos.map(v => v.url), ['https://youtu.be/abc']);
  assert.deepEqual(out[1].figures.map(f => f.pageNo), [10]);
});

