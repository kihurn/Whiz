import assert from 'node:assert/strict';
import test from 'node:test';
import { createOutbox } from '../lib/quiz-outbox.ts';
import { PASS, newRound, answer, outcome, regrade } from '../lib/round.ts';
import { coveredChapters, FINAL_SIZE, isMilestoneTest, MILESTONE_TEST_SIZE, scoreLabel, TEST_SIZE, testMaxSize, topicVerdicts } from '../lib/test-block.ts';

const eight = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

test('a block test covers its block, the final covers all', () => {
  assert.deepEqual(coveredChapters(eight, 0), ['a', 'b', 'c', 'd']);
  assert.deepEqual(coveredChapters(eight, 'final'), eight);
  assert.equal(coveredChapters(eight, 1), null); // the last block has no test, only the final
  assert.equal(coveredChapters(eight, -1), null);
  assert.equal(coveredChapters(eight, 0.5), null);
  assert.equal(coveredChapters([], 'final'), null);
  assert.equal(coveredChapters(['a'], 'final'), null); // one stage has no final
  assert.equal(coveredChapters(['a'], 0), null);
});

test('topics are solid at 80% right, otherwise to revisit, in the order of the covered topics', () => {
  const chapterOf = new Map([['q1', 'a'], ['q2', 'a'], ['q3', 'b'], ['q4', 'b'], ['q5', 'b'], ['q6', 'b'], ['q7', 'b']]);
  const answers = [
    ['q1', true], ['q2', true],
    ['q3', true], ['q4', true], ['q5', true], ['q6', true], ['q7', false],
  ].map(([questionId, correct]) => ({ questionId: questionId as string, optionId: 'x', correct: correct as boolean, ms: 1 }));
  assert.deepEqual(topicVerdicts(['b', 'a', 'z'], answers, chapterOf), [
    { chapterId: 'b', right: 4, total: 5, solid: true },
    { chapterId: 'a', right: 2, total: 2, solid: true },
  ]); // z drew nothing
  assert.equal(topicVerdicts(['a'], answers.slice(0, 1).map(a => ({ ...a, correct: false })), chapterOf)[0].solid, false);
  assert.equal(PASS, 0.8);
});

test('score labels never read as a failure', () => {
  assert.equal(scoreLabel(1), 'Solid');
  assert.equal(scoreLabel(0.8), 'Solid');
  assert.equal(scoreLabel(0.79), 'Coming along');
  assert.equal(scoreLabel(0.5), 'Coming along');
  assert.equal(scoreLabel(0.2), 'Worth another look');
  assert.ok(![1, 0.6, 0].some(s => /fail/i.test(scoreLabel(s))));
});

// 25 questions over two topics: a test draws 20, the final would draw 25.
const pool = new Map(Array.from({ length: 25 }, (_, i) => [`p${i}`, { correct: 'a', options: ['a', 'b'] }]));
const rules = { max: TEST_SIZE, hearts: null };
const dealt = [...pool.keys()].slice(0, TEST_SIZE);
const picks = (marks: string) => [...marks].map((mark, i) => ({ questionId: dealt[i], optionId: mark === '.' ? 'a' : 'b', ms: 500 }));

test('a test is regraded with no hearts: every wrong answer still lets the learner go on', () => {
  const pass = regrade('s', dealt, picks('....x...x...x...x...'), pool, rules)!; // 16 of 20 = 80%
  assert.equal(pass.score, 0.8);
  assert.equal(pass.attempts.length, 20);
  assert.equal(pass.cleared, false); // a clear is for stages only
  const below = regrade('s', dealt, picks('xxxxxxxxxx..........'), pool, rules)!; // ten wrong, round still goes on
  assert.equal(below.score, 0.5);
  assert.equal(below.attempts.length, 20);
});

test('a test claim must be the full set and nothing else', () => {
  assert.equal(regrade('s', dealt.slice(1), picks('...................'), pool, rules), null);
  assert.equal(regrade('s', dealt, picks('...................'), pool, rules), null); // 19 answers
  assert.equal(regrade('s', dealt, picks('....................'), pool), null); // a stage round would want 10
  const small = new Map([...pool].slice(0, 12)); // a pool smaller than the cap deals every question
  assert.equal(regrade('s', [...small.keys()], [...small.keys()].map(id => ({ questionId: id, optionId: 'a', ms: 1 })), small, rules)!.score, 1);
  assert.equal(FINAL_SIZE, 30);
});

test('a test round with no hearts ends only when every question is answered', () => {
  let round = newRound('s', ['p0', 'p1'], null);
  round = answer(round, { questionId: 'p0', optionId: 'b', correct: false, ms: 1 });
  assert.equal(outcome(round), 'playing');
  round = answer(round, { questionId: 'p1', optionId: 'b', correct: false, ms: 1 });
  assert.equal(outcome(round), 'done');
});

test('the outbox keeps a test round under its own slot', async () => {
  const data = new Map<string, string>();
  const store = {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k), key: (i: number) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  };
  const box = createOutbox<{ sessionId: string; slot: string }, string>(() => store, async () => 'ok', f => f.slot);
  data.set('quiz:u:test:s:0', JSON.stringify({ round: { sessionId: 'r1' } }));
  box.put('u', { sessionId: 'r1', slot: 'test:s:0' });
  await box.sync('u');
  assert.equal(box.result('r1')?.saved, 'ok');
  assert.equal(JSON.parse(data.get('quiz:u:test:s:0')!).saved, 'ok');
  assert.equal(data.has('quiz-save:u:r1'), false);
});

test('a passed block test opens its stages and the next one; a passed final opens all; a low score opens nothing', async () => {
  const { openStages } = await import('../lib/path.ts');
  const path = (passed: { kind: 'test' | 'final'; covered: string[] }[]) =>
    ({ chapters: eight.map(id => ({ id })), progress: [], passed });
  assert.deepEqual([...openStages(path([{ kind: 'test', covered: ['a', 'b', 'c', 'd'] }]))].sort(), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual([...openStages(path([{ kind: 'final', covered: eight }]))].sort(), eight);
  assert.deepEqual([...openStages(path([]))], ['a']); // loadPath lists only sessions with score >= PASS
});

test('milestone chapter tests use MILESTONE_TEST_SIZE (8) while legacy block tests use TEST_SIZE (20)', () => {
  const chaptered = [
    { id: 'c1', title: 'S1', unitTitle: 'Chapter 1: Foundations' },
    { id: 'c2', title: 'S2', unitTitle: 'Chapter 1: Foundations' },
    { id: 'c3', title: 'S3', unitTitle: 'Chapter 2: Cortex' },
    { id: 'c4', title: 'S4', unitTitle: 'Chapter 2: Cortex' },
  ];
  assert.equal(MILESTONE_TEST_SIZE, 8);
  assert.equal(isMilestoneTest(chaptered, 0), true);
  assert.equal(isMilestoneTest(chaptered, 'final'), false);
  assert.equal(testMaxSize(chaptered, 0), 8);
  assert.equal(testMaxSize(chaptered, 'final'), FINAL_SIZE);
  assert.equal(isMilestoneTest(eight, 0), false);
  assert.equal(testMaxSize(eight, 0), TEST_SIZE);

  const milestoneDealt = [...pool.keys()].slice(0, MILESTONE_TEST_SIZE);
  const milestonePicks = milestoneDealt.map(id => ({ questionId: id, optionId: 'a', ms: 100 }));
  assert.equal(regrade('m1', milestoneDealt, milestonePicks, pool, { max: testMaxSize(chaptered, 0), hearts: null })?.score, 1);
});
