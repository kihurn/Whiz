import assert from 'node:assert/strict';
import test from 'node:test';
import { entry, savedSlots, type Slot } from '../lib/quiz-slot.ts';
import { newRound, answer } from '../lib/round.ts';
import { staleGame } from '../lib/quiz-outbox.ts';

const memory = (init: Record<string, unknown>) => {
  const map = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k),
    key: (i: number) => [...map.keys()][i] ?? null, get length() { return map.size },
  };
};
const game = (answers: number, extra = {}) => {
  let round = newRound('s', ['a', 'b', 'c'], 3);
  for (const id of ['a', 'b', 'c'].slice(0, answers)) round = answer(round, { questionId: id, optionId: 'x', correct: true, ms: 1 });
  return { round, ...extra };
};

test('only unfinished stage games with an answer count as the saved slot', () => {
  const store = memory({
    'quiz:u:c1': game(2, { title: 'One', parked: true }),
    'quiz:u:c2': game(0),
    'quiz:u:c3': game(3),
    'quiz:u:test:s:0': game(1),
    'quiz:other:c4': game(1),
    'quiz-save:u:xyz': game(1),
  });
  assert.deepEqual(savedSlots(store, 'u'), [{ key: 'quiz:u:c1', chapterId: 'c1', answered: 2, total: 3, title: 'One', parked: true }]);
});

test('opening a stage: fresh, reload, resume or overwrite', () => {
  const slot = (chapterId: string, parked: boolean): Slot => ({ key: 'k' + chapterId, chapterId, answered: 1, total: 3, parked });
  assert.deepEqual(entry([], 'c1'), { kind: 'fresh' });
  assert.deepEqual(entry([slot('c1', false)], 'c1'), { kind: 'reload' });
  assert.deepEqual(entry([slot('c1', true)], 'c1'), { kind: 'resume', slot: slot('c1', true) });
  assert.deepEqual(entry([slot('c2', true)], 'c1'), { kind: 'overwrite', slots: [slot('c2', true)] });
  assert.equal(entry([slot('c1', true), slot('c2', false)], 'c1').kind, 'overwrite');
});

test('a finished game she left before its save settled does not greet her again', () => {
  const now = 1_000_000;
  assert.equal(staleGame({ saved: {}, finishedAt: now - 1000 }, now), false);
  assert.equal(staleGame({ saved: {}, finishedAt: now - 1000, left: true }, now), true);
  assert.equal(staleGame({ finishedAt: now - 1000, left: true }, now), false);
});
