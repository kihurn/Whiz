import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../lib/core-client.ts';
import {
  MAX_CHARS, MAX_PAGES, checkSections, cleanText, groupPages, noteText, notesHandler, notesRequest, unsupported, type Page,
} from '../lib/notes-gen.ts';

const words = 'Myelin is the fatty sheath that covers the axons of some neurons and speeds up impulses.';
const page = (pageNo: number, text = words, more: Partial<Page> = {}): Page => ({ pageNo, text, source: 'layer', kind: 'clean', quality: 1, ...more });

test('cleanText drops the doubled slide title and addresses', () => {
  assert.equal(cleanText('MigrationMigration\n•The movement'), 'Migration\n•The movement');
  assert.equal(cleanText('Brain\nWeight\nBrain\nWeight\n350g'), 'Brain\nWeight\n350g');
  assert.equal(cleanText('Watch https://youtu.be/abc now'), 'Watch  now');
});

test('noteText skips slides with nothing to teach', () => {
  assert.ok(noteText(page(3)));
  for (const p of [
    page(2, 'Agenda\nNeurons\nGlia\nPlasticity\nRecovery after damage to the brain and spinal cord and what helps'),
    page(9, 'References\nSperry, R. (1954). Chemoaffinity in the growth of nerve fiber patterns and connections.'),
    page(77, 'Any\nquestions?\nAny\nquestions?End', { kind: 'little-text' }),
    page(1, 'Evolution and the brain\nMs. A. Lecturer of the department', { kind: 'little-text' }),
    page(8, '=~ On Hh A”\naS H\nEN', { source: 'ocr', quality: 0.3, kind: 'little-text' }),
    page(11, 'Gyrus & SulcusGyrus & Sulcus', { kind: 'little-text' }),
  ]) assert.equal(noteText(p), null, `page ${p.pageNo}`);
});

test('groupPages keeps order and is bounded by pages and characters', () => {
  assert.deepEqual(groupPages([1, 2, 3, 4, 5, 6].map(n => page(n + 1))), [[2, 3, 4, 5], [6, 7]]);
  assert.equal(MAX_PAGES, 4);
  const long = `${words} `.repeat(20);
  assert.deepEqual(groupPages([page(2, long), page(3, long), page(4, 'Agenda')]), [[2], [3]]);
  assert.equal(noteText(page(2, `${words} `.repeat(100)))!.length, MAX_CHARS);
});

const section = {
  heading: 'Myelination', paragraphs: [] as string[], bullets: ['Glia produce myelin, which speeds up impulses.'],
  keyTerms: [] as { term: string; definition: string }[], tables: [] as { headers: string[]; rows: string[][] }[], sourcePages: [3],
};
const source = [
  { pageNo: 3, text: 'Myelination: glia produce the fatty sheath (myelin) that speeds up neural impulses. Sperry (1954) and NGF, 1200 cells.' },
  { pageNo: 4, text: 'BDNF acts in the brain.' },
];

test('the request names the pages, marks a video slide and matches its own schema', () => {
  const req = notesRequest([{ pageNo: 3, text: 'abc', video: true }]);
  assert.match(req.messages[1].content, /^Page 3:\n\(This slide links to a video\.\)\nabc$/);
  assert.equal(validate({ sections: [section] }, req.schema), true);
  assert.equal(validate({ sections: [{ ...section, sourcePages: [] }] }, req.schema), false);
  assert.ok(req.maxTokens! < 8192 - 2000);
});

test('unsupported: numbers and named terms must be on the source pages', () => {
  const ok = { ...section, bullets: ['However, Sperry reported 1,200 cells in 1954.', 'Neurons get NGF.'] };
  assert.deepEqual(unsupported(ok, `${source[0].text} neuron`), []);
  const bad = {
    ...section, heading: 'GABA', bullets: ['It was found by Golgi in 1873.'],
    keyTerms: [{ term: 'Oligodendrocyte', definition: 'A glia cell.' }],
    tables: [{ headers: ['Cell'], rows: [['glia and Schwann']] }],
  };
  assert.deepEqual(unsupported(bad, source[0].text), ['GABA', '1873', 'Golgi', 'Oligodendrocyte', 'Schwann']);
});

test('checkSections flags, holds pages to the group and drops empty sections', () => {
  const [clean, wrong, outside] = checkSections({
    sections: [
      section,
      { ...section, bullets: ['BDNF covers axons.'] }, // on page 4, but this section cites page 3
      { ...section, sourcePages: [9] },
      { ...section, bullets: ['  '] },
    ],
  }, source);
  assert.deepEqual([clean.checkFlag, clean.checkReason, clean.sourcePages], [false, null, [3]]);
  assert.equal(wrong.checkFlag, true);
  assert.match(wrong.checkReason!, /BDNF/);
  assert.deepEqual([outside.checkFlag, outside.sourcePages], [true, [3, 4]]);
  assert.match(outside.checkReason!, /Page reference/);
  assert.equal(checkSections({ sections: [{ ...section, bullets: [] }] }, source).length, 0);
  const echo = checkSections({ sections: [{ ...section, keyTerms: [{ term: 'Myelin', definition: 'myelin' }] }] }, source);
  assert.deepEqual(echo[0].keyTerms, []); // a term that only repeats itself defines nothing
});

test('a section the check catches is asked for once more; the better answer is kept', async () => {
  const sql = async () => [{ page_no: 2, text: words, source: 'layer', kind: 'clean', quality: 1 }];
  const answer = (bullet: string) => ({ sections: [{ heading: 'Myelin', paragraphs: [], bullets: [bullet], keyTerms: [], tables: [], sourcePages: [2] }] });
  const job = { userId: 'u', documentId: 'd', params: { groups: [[2]] } } as never;
  const run = async (answers: string[]) => {
    let calls = 0;
    const send = (async () => answer(answers[calls++])) as never;
    const { sections } = await notesHandler(sql, send)(job, 1) as { sections: { checkFlag: boolean }[] };
    return [calls, sections.map(s => s.checkFlag)];
  };
  assert.deepEqual(await run(['Myelin speeds up impulses.']), [1, [false]]);
  assert.deepEqual(await run(['Myelin adds 40 percent speed.', 'Myelin speeds up impulses.']), [2, [false]]);
  assert.deepEqual(await run(['Myelin adds 40 percent speed.', 'Myelin adds 50 percent speed.']), [2, [true]]);
});
