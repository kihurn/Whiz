import assert from 'node:assert/strict';
import test from 'node:test';
import { playedAt, PASS, answer, answerText, heartsLeft, isPerfect, newRound, outcome, regrade, resultCue, streak, testScore } from '../lib/round.ts';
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

test('a streak counts right answers back to the last wrong one', () => {
  assert.equal(streak(newRound('s', ids, null)), 0);
  assert.equal(streak(play(newRound('s', ids, null), '...')), 3);
  assert.equal(streak(play(newRound('s', ids, null), '.x..')), 2);
  assert.equal(streak(play(newRound('s', ids, null), '..x')), 0);
});

// A chapter of 12 questions: a round draws 10. The right option is always 'a'.
const pool = new Map(Array.from({ length: 12 }, (_, i) => [`p${i}`, { correct: 'a', options: ['a', 'b'] }]));
const dealt = [...pool.keys()].slice(0, 10);
const picks = (marks: string) => [...marks].map((mark, i) => ({ questionId: dealt[i], optionId: mark === '.' ? 'a' : 'b', ms: 1000 }));

test('the server derives correct, cleared and score from the stored answers', () => {
  const graded = regrade('s', dealt, picks('..x....x..'), pool)!;
  assert.equal(graded.cleared, true);
  assert.equal(graded.score, 0.8);
  assert.deepEqual(graded.attempts[2], { questionId: 'p2', optionId: 'b', correct: false, ms: 1000 });
});

test('the third wrong answer ends the round and later picks are dropped', () => {
  const graded = regrade('s', dealt, picks('.xxx......'), pool)!;
  assert.equal(graded.cleared, false);
  assert.equal(graded.attempts.length, 4);
  assert.equal(graded.score, 0.1);
});

test('a client cannot claim a clear it did not play', () => {
  assert.equal(regrade('s', ['p0'], picks('.'), pool), null); // too few questions dealt
  assert.equal(regrade('s', dealt, picks('.........'), pool), null); // unfinished
  assert.equal(regrade('s', Array(10).fill('p0'), picks('.'), pool), null); // repeated
  assert.equal(regrade('s', [...dealt.slice(1), 'other'], picks('..........'), pool), null); // not this chapter's
  assert.equal(regrade('s', dealt, [{ questionId: 'p0', optionId: 'zzz', ms: 1 }], pool), null); // no such option
  assert.equal(regrade('s', dealt, [{ questionId: 'p0', optionId: 'a', ms: NaN }], pool), null);
  assert.equal(regrade('s', dealt, 'nope', pool), null);
  assert.equal(regrade('s', dealt, [null], pool), null);
  assert.equal(regrade('s', [], [], new Map()), null);
});

test('a select-all pick is right only with every correct option, in any order', () => {
  const multi = new Map([['m', { correct: 'a,c', options: ['a', 'b', 'c', 'd'], multi: true }]]);
  const rules = { max: 10, hearts: 3 };
  const grade = (optionId: string) => regrade('s', ['m'], [{ questionId: 'm', optionId, ms: 1 }], multi, rules);
  assert.equal(grade('c,a')!.attempts[0].correct, true);
  assert.equal(grade('a,c')!.score, 1);
  assert.equal(grade('a')!.attempts[0].correct, false);
  assert.equal(grade('a,b,c')!.attempts[0].correct, false);
  assert.equal(grade('a,a'), null);
  assert.equal(grade('a,z'), null);
  const options = ['a', 'b', 'c'].map(id => ({ id, text: id.toUpperCase() }));
  assert.equal(answerText(options, 'a,c', true), 'A; C');
  assert.equal(answerText(options, 'b'), 'B');
});

test('item times are kept inside what the database column takes', () => {
  const graded = regrade('s', dealt, picks('..........').map((pick, i) => ({ ...pick, ms: i ? -5 : 1e12 })), pool)!;
  assert.deepEqual(graded.attempts.slice(0, 2).map(x => x.ms), [3_600_000, 0]);
});

test('the result cue follows the stage status', () => {
  const all = play(newRound('s', ids, 3), '.....');
  const most = play(newRound('s', ids, 3), '.x...');
  assert.equal(resultCue(play(newRound('s', ids, 3), 'xxx'), 'learning', 'learning').title, 'Let\u2019s try a fresh set');
  assert.equal(resultCue(all, 'not-started', 'learning').title, 'All 5 right');
  assert.equal(resultCue(most, 'not-started', 'learning').title, 'Round cleared');
  assert.equal(resultCue(all, 'getting-there', 'mastered').title, 'You\u2019ve got this chapter');
  assert.equal(resultCue(most, 'refresh', 'mastered').title, 'Fresh and blooming');
  // The server refused the round: nothing reads as a success.
  assert.equal(resultCue(all, 'learning', 'learning', true).title, 'Round not saved');
  assert.equal(resultCue(play(newRound('s', ids, 3), 'xxx'), 'learning', 'learning', true).kind, 'ended');
  // Hidden scores: no count in the title.
  assert.equal(resultCue(all, 'not-started', 'learning', false, true).title, 'Every one right');
  assert.equal(resultCue(most, 'not-started', 'learning', false, true).title, 'Round cleared');
  // Already mastered: an ordinary clear.
  assert.equal(resultCue(most, 'mastered', 'mastered').title, 'Round cleared');
});

import { formatQuestionAnswer, toRegradeEntry } from '../lib/round.ts';

test('regrade validates structured rubric self-grade (>= 60% passes)', () => {
  const q = toRegradeEntry({
    id: 'st1',
    type: 'structured',
    prompt: 'Describe neurulation.',
    options: [],
    correct: 'rubric',
    explanation: null,
    keyPoints: ['Plate thickens', 'Folds elevate', 'Tube closes', 'Crest migrates', 'Anterior becomes brain'],
    modelAnswer: 'Neural plate folds into tube.',
  });
  const mp = new Map([['st1', q]]);
  const rules = { max: 10, hearts: 3 };
  // 3/5 = 60% -> pass
  const pass = regrade('s', ['st1'], [{ questionId: 'st1', optionId: JSON.stringify({ text: 'ok', checked: [0, 2, 4] }), ms: 500 }], mp, rules);
  assert.equal(pass?.attempts[0].correct, true);
  // 2/5 = 40% -> fail
  const fail = regrade('s', ['st1'], [{ questionId: 'st1', optionId: JSON.stringify({ text: 'ok', checked: [0, 1] }), ms: 500 }], mp, rules);
  assert.equal(fail?.attempts[0].correct, false);
  // out of range index rejected
  assert.equal(regrade('s', ['st1'], [{ questionId: 'st1', optionId: JSON.stringify({ text: 'ok', checked: [99] }), ms: 500 }], mp, rules), null);
});

test('regrade validates matching pairs regardless of submission order', () => {
  const full = {
    id: 'm1',
    type: 'matching' as const,
    prompt: 'Match.',
    options: [],
    leftItems: [{ id: 'l0', text: 'A' }, { id: 'l1', text: 'B' }],
    rightItems: [{ id: 'r1', text: '2' }, { id: 'r0', text: '1' }],
    correct: 'l0:r0,l1:r1',
    explanation: null,
  };
  const mp = new Map([['m1', toRegradeEntry(full)]]);
  const rules = { max: 10, hearts: 3 };
  assert.equal(regrade('s', ['m1'], [{ questionId: 'm1', optionId: 'l1:r1,l0:r0', ms: 100 }], mp, rules)?.attempts[0].correct, true);
  assert.equal(regrade('s', ['m1'], [{ questionId: 'm1', optionId: 'l0:r1,l1:r0', ms: 100 }], mp, rules)?.attempts[0].correct, false);
  assert.equal(regrade('s', ['m1'], [{ questionId: 'm1', optionId: 'l0:r0,l0:r1', ms: 100 }], mp, rules), null);
  assert.equal(formatQuestionAnswer(full), 'A → 1; B → 2');
});

test('regrade validates cloze word-bank fills and rejects non-bank words', () => {
  const full = {
    id: 'c1',
    type: 'cloze' as const,
    prompt: 'Fill in.',
    options: [],
    template: 'The {{0}} encloses the {{1}}.',
    blanks: ['dura mater', 'brain'],
    distractors: ['axon'],
    correct: '["dura mater","brain"]',
    explanation: null,
  };
  const mp = new Map([['c1', toRegradeEntry(full)]]);
  const rules = { max: 10, hearts: 3 };
  assert.equal(regrade('s', ['c1'], [{ questionId: 'c1', optionId: JSON.stringify(['Dura Mater', 'brain']), ms: 100 }], mp, rules)?.attempts[0].correct, true);
  assert.equal(regrade('s', ['c1'], [{ questionId: 'c1', optionId: JSON.stringify(['axon', 'brain']), ms: 100 }], mp, rules)?.attempts[0].correct, false);
  assert.equal(regrade('s', ['c1'], [{ questionId: 'c1', optionId: JSON.stringify(['hacked', 'brain']), ms: 100 }], mp, rules), null);
  assert.equal(formatQuestionAnswer(full), 'The dura mater encloses the brain.');
});

test('a short stage is not cleared by wrong answers alone', () => {
  assert.equal(outcome(play(newRound('s', ['a', 'b'], 3), 'xx')), 'ended');
  assert.equal(outcome(play(newRound('s', ['a', 'b'], 3), 'x.')), 'cleared');
});

test('playedAt keeps the real finish time inside the round and never in the future', () => {
  const ms = (finished: unknown) => playedAt(1000, finished, 5000).finishedAt.getTime();
  assert.equal(ms(3000), 3000);
  assert.equal(ms(9000), 5000);
  assert.equal(ms(10), 1000);
  assert.equal(ms(undefined), 5000);
  assert.equal(ms('3000'), 5000);
});
