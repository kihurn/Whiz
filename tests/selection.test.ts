import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrange, selectAcross, selectQuestions, shuffle, shuffleOptions } from '../lib/selection.ts';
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

test('a stage round of 10 is 4 easy, 4 medium, 2 hard', () => {
  assert.deepEqual(mix(selectQuestions(bank, 10)), [4, 4, 2]);
  assert.deepEqual(mix(selectQuestions(bank, 7)), [3, 3, 1]); // a smaller round scales
});

test('tests and the final lean hard', () => {
  const pools = ['a', 'b', 'c', 'd'].map(name => [...make(`${name}-e`, 20, 1), ...make(`${name}-m`, 20, 2), ...make(`${name}-h`, 20, 3)]);
  assert.deepEqual(mix(selectAcross(pools, 20)), [4, 8, 8]);
  assert.deepEqual(mix(selectAcross(pools.slice(0, 3), 30)), [6, 12, 12]);
});

test('a short tier is made up from the nearest one', () => {
  const pool = (e: number, m: number, h: number) => [...make('e', e, 1), ...make('m', m, 2), ...make('h', h, 3)];
  assert.deepEqual(mix(selectQuestions(pool(9, 9, 0), 10)), [4, 6, 0]); // hard comes from medium
  assert.deepEqual(mix(selectQuestions(pool(0, 9, 9), 10)), [0, 8, 2]); // easy comes from medium
  assert.deepEqual(mix(selectQuestions(pool(9, 0, 9), 10)), [8, 0, 2]); // medium: the heavier neighbour
  assert.deepEqual(mix(selectQuestions(pool(0, 0, 12), 10)), [0, 0, 10]);
});

test('easy first, hard in the middle, and no two hard ones together while others remain', () => {
  const touching = (list: Pickable[]) => list.some((q, i) => i > 0 && q.difficulty === 3 && list[i - 1].difficulty === 3);
  for (let n = 0; n < 200; n++) {
    const round = selectQuestions(bank, 10);
    assert.equal(round[0].difficulty, 1);
    assert.notEqual(round[9].difficulty, 3);
    assert.equal(touching(round), false);
  }
  for (const [e, m, h] of [[1, 4, 5], [2, 2, 3], [0, 6, 6], [1, 0, 1]]) {
    const list = arrange([...make('e', e, 1), ...make('m', m, 2), ...make('h', h, 3)]);
    assert.equal(list.length, e + m + h);
    assert.equal(touching(list), false, `${e} ${m} ${h}`);
  }
  assert.equal(arrange(make('h', 3, 3)).length, 3);
  assert.equal(arrange([...make('m', 1, 2), ...make('h', 3, 3)])[0].difficulty, 2);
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
  assert.deepEqual(mix(selectQuestions(bank, 50, ids(make('e', 45)))), [20, 20, 10]);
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

test('shuffleOptions deterministically shuffles matching right column and cloze word bank per session seed', () => {
  const sample = [
    {
      id: 'm',
      type: 'matching',
      options: [],
      rightItems: [{ id: 'r0', text: '0' }, { id: 'r1', text: '1' }, { id: 'r2', text: '2' }, { id: 'r3', text: '3' }],
    },
    {
      id: 'c',
      type: 'cloze',
      options: [],
      bank: [{ id: 'w0', text: 'a' }, { id: 'w1', text: 'b' }, { id: 'w2', text: 'c' }, { id: 'w3', text: 'd' }],
    },
  ];
  const a1 = shuffleOptions(sample, 'seed-1');
  const a2 = shuffleOptions(sample, 'seed-1');
  assert.deepEqual(a1, a2);
  assert.equal(a1[0].rightItems?.length, 4);
  assert.equal(a1[1].bank?.length, 4);
});
