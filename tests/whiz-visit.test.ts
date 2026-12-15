import assert from 'node:assert/strict';
import test from 'node:test';
import { lookBefore, noteExpired, planVisit } from '../components/whiz-visit.ts';

type Look = Parameters<typeof planVisit>[1]['plants'][number];
const look = (id: string, state: Look['state'], clears?: number, tier = 0): Look => ({ id, state, tier, clears });
const at = (stage: string, ...plants: Look[]) => ({ at: stage, plants });

test('a first visit or an unchanged path leaves Whiz standing', () => {
  const now = at('b', look('a', 'mastered'), look('b', 'stone'));
  assert.deepEqual(planVisit(null, now), { water: undefined, grown: [], from: undefined });
  assert.deepEqual(planVisit(now, now), { water: undefined, grown: [], from: undefined });
});

test('Whiz hops from the stage that was next', () => {
  assert.equal(planVisit(at('a', look('a', 'stone')), at('b', look('a', 'stone'))).from, 'a');
});

test('a refreshed plant is watered, and Whiz starts there', () => {
  const plan = planVisit(at('b', look('a', 'refresh')), at('b', look('a', 'mastered', undefined, 1)));
  assert.equal(plan.water?.to.id, 'a');
  assert.deepEqual([plan.grown, plan.from], [[], 'a']);
});

test('every step forward grows: a new state, a ring part, an extra tier', () => {
  const steps = [
    [look('a', 'stone'), look('a', 'learning', 1)],
    [look('a', 'learning', 1), look('a', 'getting-there', 2)],
    [look('a', 'getting-there', 1), look('a', 'getting-there', 2)],
    [look('a', 'getting-there', 2), look('a', 'mastered')],
    [look('a', 'mastered'), look('a', 'mastered', undefined, 1)],
  ];
  for (const [from, to] of steps) assert.equal(planVisit(at('a', from), at('b', to)).grown.length, 1);
});

test('going thirsty, or staying thirsty, plays nothing', () => {
  for (const before of ['mastered', 'refresh'] as const) {
    const plan = planVisit(at('b', look('a', before)), at('b', look('a', 'refresh', undefined, 1)));
    assert.deepEqual(plan, { water: undefined, grown: [], from: undefined });
  }
});

test('a clear that was not seen yet plays even without a last visit', () => {
  const now = at('a', look('a', 'learning', 1, -2));
  const before = lookBefore('a', { before: 'not-started', clears: 1 });
  assert.deepEqual(before, look('a', 'stone', undefined, -3));
  assert.equal(planVisit(null, now, [before]).grown.length, 1);
  assert.equal(planVisit(null, now).grown.length, 0);
  assert.deepEqual(lookBefore('a', { before: 'getting-there', clears: 3 }), look('a', 'getting-there', 2, -1));
});

test('a note expires after ten minutes, one without a time never does', () => {
  assert.equal(noteExpired({ before: 'learning', clears: 2, at: 1000 }, 1000 + 10 * 60_000), false);
  assert.equal(noteExpired({ before: 'learning', clears: 2, at: 1000 }, 1001 + 10 * 60_000), true);
  assert.equal(noteExpired({ before: 'learning', clears: 2 }, 1e15), false);
});
