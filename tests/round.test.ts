import assert from 'node:assert/strict';
import test from 'node:test';
import { PASS, answer, heartsLeft, isPerfect, newRound, outcome, testScore } from '../lib/round.ts';
import type { Round } from '../lib/round.ts';

const ids = ['q1', 'q2', 'q3', 'q4', 'q5'];
const a = (questionId: string, correct: boolean) => ({ questionId, optionId: 'o', correct, ms: 1000 });
// Answers q1, q2, ... in order; 'x' is wrong, '.' is right.
const play = (round: Round, marks: string) =>
  [...marks].reduce((r, mark, i) => answer(r, a(r.questionIds[i], mark === '.')), round);

test('the second wrong answer ends a stage round', () => {
  const ended = play(newRound('s', ids, 2), 'x.x');
  assert.equal(outcome(ended), 'ended');
  assert.equal(heartsLeft(ended), 0);
  assert.deepEqual(answer(ended, a('q4', true)), ended);
  // Also on the last question, where every question is answered.
  assert.equal(outcome(play(newRound('s', ids, 2), 'x...x')), 'ended');
});

test('one wrong of five clears, not perfect', () => {
  const round = play(newRound('s', ids, 2), '.x...');
  assert.equal(outcome(round), 'cleared');
  assert.equal(heartsLeft(round), 1);
  assert.equal(isPerfect(round), false);
});

test('a two-question topic gives a two-long round', () => {
  const half = play(newRound('s', ['q1', 'q2'], 2), '.');
  assert.equal(outcome(half), 'playing');
  assert.equal(isPerfect(half), false);
  const round = play(newRound('s', ['q1', 'q2'], 2), '..');
  assert.equal(outcome(round), 'cleared');
  assert.equal(isPerfect(round), true);
});

test('a repeat answer changes nothing and nothing is mutated', () => {
  const fresh = newRound('s', ids, 2);
  const one = play(fresh, '.');
  assert.deepEqual(fresh.answers, []);
  assert.deepEqual(answer(one, a('q1', false)), one);
});

test('a test has no hearts and runs to the last question', () => {
  let round = newRound('s', ids, null);
  for (const [i, id] of ids.entries()) {
    assert.equal(outcome(round), 'playing', `before question ${i + 1}`);
    round = answer(round, a(id, i > 2));
  }
  assert.equal(outcome(round), 'done');
  assert.equal(heartsLeft(round), null);
  assert.equal(testScore(round), 0.4);
  assert.equal(PASS, 0.8);
});

test('a round restored from JSON carries on the same way', () => {
  const live = play(newRound('s', ids, 2), '.x');
  const restored: Round = JSON.parse(JSON.stringify(live));
  assert.deepEqual(restored, live);
  // A retried send after reconnecting must not cost a second heart.
  assert.deepEqual(answer(restored, a('q2', false)), live);
  const next = answer(restored, a('q3', false));
  assert.deepEqual(next, answer(live, a('q3', false)));
  assert.equal(outcome(next), 'ended');
  const testRound: Round = JSON.parse(JSON.stringify(newRound('s', ids, null)));
  assert.equal(testRound.hearts, null);
  const played = play(testRound, 'xxx..');
  assert.equal(outcome(played), 'done');
  assert.equal(testScore(played), 0.4);
});

test('an empty round cannot be made', () => {
  assert.throws(() => newRound('s', [], 2));
  assert.throws(() => newRound('s', [], null));
});

test('an answer to a question outside the round is ignored', () => {
  const playing = play(newRound('s', ids, 2), '.');
  assert.equal(answer(playing, a('other', false)), playing);
  const cleared = play(newRound('s', ids, 2), '.....');
  assert.equal(outcome(cleared), 'cleared');
  assert.equal(answer(cleared, a('other', false)), cleared);
});

test('changing the source list does not change the round', () => {
  const source = [...ids];
  const round = newRound('s', source, 2);
  source.pop();
  assert.deepEqual(round.questionIds, ids);
});
