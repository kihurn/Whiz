import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAttempt, filterQuestions, getResults, gradeCard, quizLengths, recordDraw, selectQuestions } from '../public/engine.js';

const bank = [['easy', 45], ['intermediate', 40], ['hard', 15]].flatMap(([difficulty, count]) =>
  Array.from({ length: count }, (_, index) => ({ id: `${difficulty}-${index}`, difficulty }))
);
const mix = questions => ['easy', 'intermediate', 'hard'].map(difficulty =>
  questions.filter(question => question.difficulty === difficulty).length
);

test('quiz sizes cap at the eligible pool while retaining the requested history size', () => {
  assert.deepEqual(quizLengths(6), [['50', 'All 6 questions']]);
  assert.deepEqual(quizLengths(1), [['50', '1 question']]);
  assert.deepEqual(quizLengths(42, '100'), [['30', '30 questions'], ['100', 'All 42 questions']]);
  assert.deepEqual(quizLengths(70, '30'), [['30', '30 questions'], ['50', '50 questions'], ['100', 'All 70 questions']]);
});

test('flashcard grades follow card IDs across shuffled filters and can be revised', () => {
  const progress = { ids: ['notes', 'bonus'], index: 0, reviewedIds: [], learnedIds: [] };
  gradeCard(progress, 'notes', true);
  gradeCard(progress, 'notes', true);
  const restored = JSON.parse(JSON.stringify({ ...progress, ids: ['bonus'], index: 0 }));
  gradeCard(restored, 'bonus', false);
  assert.deepEqual(restored.learnedIds, ['notes']);
  assert.deepEqual(restored.reviewedIds, ['notes', 'bonus']);
  gradeCard(restored, 'notes', false);
  assert.deepEqual(restored.learnedIds, []);
  assert.deepEqual(restored.reviewedIds, ['notes', 'bonus']);
});

test('two 50-question attempts cover the bank without repeats and split rounding', () => {
  const first = selectQuestions(bank, 50);
  const second = selectQuestions(bank, 50, first.map(question => question.id), 1);
  assert.deepEqual(mix(first), [23, 20, 7]);
  assert.deepEqual(mix(second), [22, 20, 8]);
  assert.equal(new Set([...first, ...second].map(question => question.id)).size, 100);
});

test('sets of 30 alternate the rounded mark and 100 keeps the exact mix', () => {
  assert.deepEqual(mix(selectQuestions(bank, 30, [], 0)), [14, 12, 4]);
  assert.deepEqual(mix(selectQuestions(bank, 30, [], 1)), [13, 12, 5]);
  assert.deepEqual(mix(selectQuestions(bank, 100)), [45, 40, 15]);
});

test('retains unseen questions when there are too few in a bucket and never duplicates within a set', () => {
  const onlyEasy = bank.filter(question => question.difficulty === 'easy');
  const selected = selectQuestions(onlyEasy, 30, onlyEasy.slice(0, 30).map(question => question.id));
  assert.equal(new Set(selected.map(question => question.id)).size, 30);
  assert.ok(onlyEasy.slice(30).every(question => selected.includes(question)));
  assert.equal(selectQuestions(onlyEasy.slice(0, 3), 50).length, 3);
  assert.deepEqual(selectQuestions([], 50), []);
});

test('maintains quota when part of a difficulty has been seen and restarts an exhausted pool', () => {
  const seenEasy = bank.filter(question => question.difficulty === 'easy').map(question => question.id);
  assert.deepEqual(mix(selectQuestions(bank, 50, seenEasy)), [23, 20, 7]);
  const onlyEasy = bank.filter(q => q.difficulty === 'easy');
  const first = onlyEasy.slice(0,30);
  const second = selectQuestions(onlyEasy,30,recordDraw([],first));
  const history = recordDraw(recordDraw([], first),second);
  const third = selectQuestions(onlyEasy,30,history);
  assert.equal(onlyEasy.filter(q => !second.includes(q) && third.includes(q)).length,15);
});

test('bonus and notes filters are exclusive and combine with topic and difficulty', () => {
  const sample = [
    { id: 'a', basis: 'notes', topicId: 'first', difficulty: 'easy' },
    { id: 'b', basis: 'bonus', topicId: 'first', difficulty: 'easy' },
    { id: 'c', basis: 'bonus', topicId: 'first', difficulty: 'hard' },
    { id: 'd', basis: 'bonus', topicId: 'second', difficulty: 'easy' },
  ];
  assert.deepEqual(filterQuestions(sample, {}).map(question => question.id), ['a']);
  assert.deepEqual(filterQuestions(sample, {
    topic: 'first', difficulty: 'easy', bonusOnly: true,
  }).map(question => question.id), ['b']);
});

test('serialized attempts preserve option order and grade by ID and individual parts', () => {
  const questions = [
    {
      id: 'mc', type: 'multipleChoice', correctOptionId: 'a',
      options: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    },
    { id: 'short', type: 'shortAnswer' },
    { id: 'structure', type: 'structured', parts: [{ id: 'a' }, { id: 'b' }] },
  ];
  const attempt = createAttempt(questions, () => 0);
  assert.deepEqual(attempt.optionIds.mc, ['b', 'c', 'a']);
  attempt.answers = [{ optionId: 'a' }, { marks: [true] }, { marks: [false, true], texts: ['x', 'y'] }];
  const resumed = JSON.parse(JSON.stringify(attempt));
  assert.deepEqual(resumed.optionIds.mc, ['b', 'c', 'a']);
  assert.deepEqual(resumed.answers[2].texts, ['x', 'y']);
  assert.deepEqual(getResults(questions, resumed), { correct: 3, total: 4, missed: ['structure'] });
});
