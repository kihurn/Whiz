import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mapPack } from '../scripts/seed.ts';

const pack = JSON.parse(readFileSync(new URL('../legacy/seed/wakefulness-sleep.json', import.meta.url), 'utf8'));
const { subject, chapters, questions } = mapPack(pack);
const byId = (id: string) => questions.find(q => q.legacyId === id)!;

test('maps the pack to one subject and its chapters', () => {
  assert.deepEqual(subject, { legacyId: 'wakefulness-sleep', name: 'Wakefulness & Sleep' });
  assert.equal(chapters.length, 5);
  assert.deepEqual(chapters[0], { legacyId: 'circadian-rhythms', title: 'Circadian rhythms', orderIndex: 0 });
  const topics = new Set(chapters.map(c => c.legacyId));
  assert.ok(questions.every(q => topics.has(q.chapterLegacyId)));
  assert.equal(new Set(questions.map(q => q.legacyId)).size, questions.length);
});

test('counts each question type and keeps bonus items marked', () => {
  const of = (type: string) => questions.filter(q => q.type === type);
  assert.equal(of('mcq').length, 112);
  assert.equal(of('flashcard').length, 39);
  assert.equal(of('structured').length, 15);
  assert.equal(questions.filter(q => q.type !== 'flashcard' && q.isBonus).length, 17);
  assert.equal(of('flashcard').filter(q => q.isBonus).length, 7);
});

test('maps the fields of each type', () => {
  const mcq = byId('mcq-001');
  assert.equal(mcq.correctAnswer, 'opt-1');
  assert.equal(mcq.difficulty, 1);
  assert.deepEqual(mcq.options![0], { id: 'opt-1', text: 'Retinohypothalamic pathway' });

  const short = byId('short-001');
  assert.equal(short.difficulty, 2);
  assert.match(short.modelAnswer!, /^Ambient light/);
  assert.equal(short.markingPoints!.length, 3);
  assert.equal(short.correctAnswer, null);

  const card = byId('card-001');
  assert.equal(card.difficulty, 2);
  assert.match(card.correctAnswer!, /^The master circadian clock/);
  assert.equal(card.options, null);
});
