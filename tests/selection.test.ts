import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectAcross, selectQuestions, shuffle } from '../lib/selection.ts';
import type { Difficulty, Pickable } from '../lib/selection.ts';

const make = (prefix: string, count: number, difficulty: Difficulty = 1): Pickable[] =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}`, difficulty }));
// 45 easy, 40 medium, 15 hard.
const bank = [...make('e', 45, 1), ...make('m', 40, 2), ...make('h', 15, 3)];
// 9 easy, 8 medium, 3 hard.
const topic = (name: string) =>
  [...make(`${name}-e`, 9, 1), ...make(`${name}-m`, 8, 2), ...make(`${name}-h`, 3, 3)];
const ids = (questions: Pickable[]) => questions.map(question => question.id);
const mix = (questions: Pickable[]) =>
  [1, 2, 3].map(difficulty => questions.filter(question => question.difficulty === difficulty).length);
const countByTopic = (questions: Pickable[]) =>
  ['a', 'b', 'c', 'd'].map(name => questions.filter(question => question.id.startsWith(`${name}-`)).length);

test('shuffle returns a reordered copy', () => {
  const items = ['a', 'b', 'c'];
  assert.deepEqual(shuffle(items, () => 0), ['b', 'c', 'a']);
  assert.deepEqual(items, ['a', 'b', 'c']);
});

test('two 50-question attempts cover the bank without repeats and split rounding', () => {
  const first = selectQuestions(bank, 50);
  const second = selectQuestions(bank, 50, ids(first), 1);
  assert.deepEqual(mix(first), [23, 20, 7]);
  assert.deepEqual(mix(second), [22, 20, 8]);
  assert.equal(new Set(ids([...first, ...second])).size, 100);
});

test('sets of 30 alternate the rounded mark and 100 keeps the exact mix', () => {
  assert.deepEqual(mix(selectQuestions(bank, 30, [], 0)), [14, 12, 4]);
  assert.deepEqual(mix(selectQuestions(bank, 30, [], 1)), [13, 12, 5]);
  assert.deepEqual(mix(selectQuestions(bank, 100)), [45, 40, 15]);
});

test('retains unseen questions when a bucket runs short and never duplicates within a set', () => {
  const easy = make('e', 45);
  const selected = selectQuestions(easy, 30, ids(easy.slice(0, 30)));
  assert.equal(new Set(ids(selected)).size, 30);
  assert.ok(easy.slice(30).every(question => selected.includes(question)));
  assert.deepEqual(selectQuestions([], 50), []);
});

test('pool smaller than size returns the whole pool', () => {
  assert.equal(selectQuestions(make('e', 2), 5).length, 2);
});

test('maintains quota when part of a difficulty has been seen', () => {
  assert.deepEqual(mix(selectQuestions(bank, 50, ids(make('e', 45)))), [23, 20, 7]);
});

test('the latest occurrence of a repeated id counts when an exhausted pool restarts', () => {
  const easy = make('e', 45);
  const first = easy.slice(0, 30);
  const second = selectQuestions(easy, 30, ids(first));
  const third = selectQuestions(easy, 30, ids([...first, ...second]));
  assert.equal(easy.filter(q => !second.includes(q) && third.includes(q)).length, 15);
  // 'e-0' was seen first and again last, so 'e-1' is the least recently seen.
  assert.deepEqual(ids(selectQuestions(easy.slice(0, 2), 1, ['e-0', 'e-1', 'e-0'])), ['e-1']);
});

test('even split across topics', () => {
  const pools = ['a', 'b', 'c', 'd'].map(name => make(name, 20));
  assert.deepEqual(countByTopic(selectAcross(pools, 20)), [5, 5, 5, 5]);
});

test('spare slots rotate between topics', () => {
  const pools = ['a', 'b', 'c', 'd'].map(name => make(name, 20));
  assert.deepEqual(countByTopic(selectAcross(pools, 6, [], () => 0)).sort(), [1, 1, 2, 2]);
  assert.notDeepEqual(
    countByTopic(selectAcross(pools, 6, [], () => 0)),
    countByTopic(selectAcross(pools, 6, [], () => 0.99)),
  );
});

test('a short topic gives its spare slots away', () => {
  const selected = selectAcross([make('a', 2), make('b', 20)], 20);
  assert.equal(new Set(ids(selected)).size, 20);
  assert.deepEqual(countByTopic(selected), [2, 18, 0, 0]);
});

test('asking for more than the topics hold returns everything once', () => {
  assert.equal(new Set(ids(selectAcross([make('a', 2), [], make('c', 3)], 30))).size, 5);
  assert.deepEqual(selectAcross([], 30), []);
});

test('tests split across topics can still draw hard questions', () => {
  const pools = ['a', 'b', 'c', 'd'].map(topic);
  assert.ok(mix(selectAcross(pools, 20, [], () => 0))[2] > 0);
});

test('tests split across topics draw unseen questions first', () => {
  const pools = ['a', 'b', 'c', 'd'].map(name => make(name, 20));
  const seen = pools.flatMap(pool => ids(pool.slice(0, 15)));
  assert.ok(selectAcross(pools, 20, seen).every(question => !seen.includes(question.id)));
});
