import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPage, pageKind, repeatedLines, stripRepeated } from '../lib/note-quality.ts';

// Fixtures: text pdf.js returned for the two sample decks (pages cut short), and invented bad pages (marked synthetic).
const GOOD = {
  deck1p3: 'Deep   Convolutional   Models \n What are   DCNs? \n •   Convolutional   Neural   Networks   ( ConvNets   or   CNNs)   are   a   category   of\n neural networks that have proven very effective in areas such as image\n recognition,   object detection ,   image segmentation and classification .\n •   ConvNets   have   been successful in identifying faces ,   objects   and traffic\n signs apart from powering vision in robots and self driving cars .',
  deck1p2: 'Table of   Contents \n 1.   Deep   Convolutional   Models\n 2.   Classic   Networks\n 3.   ResNets and   Why   ResNets   Works\n 4.   Networks and   Networks 1x1   Convolutions\n 5. Inception   Networks   Motivation',
  deck2p24: 'Lecture 6   ·   Professional Ethics, Secure Software and Emerging Technologies   ITS67204/ITS610504 PPIS \n DISCUSSION \n You Find Serious Wrongdoing: What Do You Do? \n 1 \n Record the facts \n Dates, systems and\n evidence, gathered\n lawfully \n 2 \n Use internal channels \n Line manager, ethics\n hotline, audit or\n compliance \n PROTECT YOURSELF \n Disclose responsibly \n •   Act in good faith, without personal gain \n •   Do not take part in the wrongdoing',
};
const HEADER = 'Lecture 6   ·   Professional Ethics, Secure Software and Emerging Technologies   ITS67204/ITS610504 PPIS';
const PICTURE = {
  deck1p14: 'Operation of   CNN',
  deck1p16: 'The   Convolution Steps',
  deck1p43: 'Thank you',
  deck1p29: 'Training using   Backpropagation \n Forward   Path \n Conv   Dense\n X Y\n Output\n Points',
  deck2TitleOnly: HEADER + ' \n CASE STUDY \n Equifax breach', // synthetic: header plus a title
  blank: ' \n  ',
};
const BAD = {
  spaced: 'L e c t u r e   3 :   D e e p   C o n v o l u t i o n a l   M o d e l s   W h a t   a r e   D C N s ?   C o n v o l u t i o n a l   N e u r a l   N e t w o r k s', // synthetic
  junk: 'Tlie ~~ qvx ;;| rrtt bnm kkkk zzxq wrtp \n |||| ^^ ` pqzx fgh\\ jjkk lmnb vcxz qwrt psdf ghjk', // synthetic
  replacement: '��� ab�� de��� ���� ok�� ����� fg�� ��� hi������ jk', // synthetic
  vowelless: 'Cnvltnl ntwrks prfrm wll ndr ths mdl bt smtms fl wth lrg dtsts nd lng trnng tms prcsng pwr rqrmnts', // synthetic
};

test('clean pages from both decks are not flagged', () => {
  for (const [name, text] of Object.entries(GOOD)) {
    const r = checkPage(text, { boilerplate: [HEADER] });
    assert.equal(r.flagged, false, `${name}: ${r.reason}`);
    assert.ok(r.quality >= 0.8, `${name}: ${r.quality}`);
  }
});

test('bullets, numbering and punctuation do not count as words', () => {
  const bullets = '•\n •\n ·\n 1.\n -\n ,\n ;\n';
  const r = checkPage(bullets);
  assert.equal(r.flagged, true);
  assert.equal(r.reason, 'blank');
  assert.ok(r.quality <= 0.2);
});

test('picture pages that return only a title or a few labels are flagged', () => {
  for (const [name, text] of Object.entries(PICTURE)) {
    const r = checkPage(text, { boilerplate: [HEADER] });
    assert.equal(r.flagged, true, name);
    assert.ok(r.quality < 0.5, `${name}: ${r.quality}`);
  }
  assert.equal(checkPage(PICTURE.deck1p14).reason, 'title-only');
  assert.equal(checkPage(PICTURE.deck1p29).reason, 'little-text');
  assert.equal(checkPage(PICTURE.blank).reason, 'blank');
  assert.equal(checkPage(PICTURE.deck2TitleOnly, { boilerplate: [HEADER] }).reason, 'title-only');
});

test('a repeated header does not make a picture page look like a text page', () => {
  assert.equal(checkPage(PICTURE.deck2TitleOnly).flagged, false); // without the header list it passes: that is why the list exists
  assert.equal(checkPage(PICTURE.deck2TitleOnly, { boilerplate: [HEADER] }).flagged, true);
});

test('gibberish is flagged with a low score', () => {
  for (const [name, text] of Object.entries(BAD)) {
    const r = checkPage(text);
    assert.equal(r.flagged, true, name);
    assert.equal(r.reason, 'gibberish', name);
    assert.ok(r.quality < 0.5, `${name}: ${r.quality}`);
  }
});

test('acronyms, numbers and camel-case names are real words', () => {
  const text = 'GoogLeNet and ResNet beat AlexNet on ImageNet in 2012 and 2015 \n The CNN uses ReLU, 3x3 filters and 1x1 convolutions \n Results: top-5 error 6.67% at ILSVRC';
  const r = checkPage(text);
  assert.equal(r.flagged, false);
});

test('quality is always between 0 and 1', () => {
  for (const text of [...Object.values(GOOD), ...Object.values(PICTURE), ...Object.values(BAD), '']) {
    const { quality } = checkPage(text);
    assert.ok(quality >= 0 && quality <= 1);
  }
});

test('repeatedLines finds the header shared by most pages and ignores page numbers', () => {
  const pages = [1, 2, 3, 4, 5].map(n => `${HEADER} \n Topic ${n} \n body text number ${n}`);
  assert.deepEqual(repeatedLines(pages), [HEADER.replace(/\s+/g, ' ')]);
  assert.deepEqual(repeatedLines(pages.slice(0, 2)), []); // too few pages to tell
});

// The Lecture 6 shape: a header of about 100 characters on every page, then the page's own text.
const L6 = 'ITS67204/ITS610504 PPIS Lecture 6 · Professional Ethics, Secure Software and Emerging Technologies';
const l6 = [1, 2, 3, 4, 5, 6].map(n => `${L6}\nSlide topic ${n}\nThe body of page ${n} explains the idea in a few plain words here.\n${n}`);

test('stripRepeated removes the header and keeps the page text', () => {
  const header = repeatedLines(l6);
  assert.deepEqual(header, [L6]);
  assert.equal(stripRepeated(l6[2], header), 'Slide topic 3\nThe body of page 3 explains the idea in a few plain words here.\n3');
  assert.equal(stripRepeated('keep me', []), 'keep me');
});

test('a header with a page number on it still counts as the same header', () => {
  const pages = [1, 2, 3, 4].map(n => `${L6} ${n}\nTopic ${n}`);
  assert.equal(stripRepeated(pages[0], repeatedLines(pages)), 'Topic 1');
});

test('a long header glued to the start of a line is cut off, a short phrase is not', () => {
  assert.equal(stripRepeated(`${L6} Cover title`, [L6]), 'Cover title');
  assert.equal(stripRepeated('Ethics of AI', ['Ethics']), 'Ethics of AI');
});

test('a page of only the header becomes empty, and is flagged blank', () => {
  const header = repeatedLines(l6);
  assert.equal(stripRepeated(L6, header), '');
  assert.equal(checkPage(L6, { boilerplate: header }).reason, 'blank');
});

test('pageKind tells picture, video, little text and clean apart', () => {
  const kind = (t: string, v = false) => pageKind(checkPage(t, { boilerplate: [HEADER] }), v);
  assert.equal(kind(PICTURE.deck1p14), 'picture');
  assert.equal(kind(PICTURE.deck1p43), 'picture');
  assert.equal(kind(PICTURE.deck2TitleOnly), 'picture');
  assert.equal(kind(PICTURE.blank), 'picture');
  assert.equal(kind(PICTURE.deck1p29), 'little-text');
  assert.equal(kind(BAD.junk), 'little-text');
  assert.equal(kind(GOOD.deck1p3), 'clean');
  assert.equal(kind(PICTURE.deck1p16, true), 'video');
  assert.equal(kind(GOOD.deck1p3, true), 'video');
});
