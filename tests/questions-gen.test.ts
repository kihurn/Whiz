import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '@neondatabase/serverless';
import { validate } from '../lib/core-client.ts';
import { createJob, getJob, runNextBatch, type Exec } from '../lib/jobs.ts';
import {
  checkCard, checkQuestion, planQuestions, questionsHandler, questionsRequest, sectionText, sortItems, toRow, type RawQuestion,
} from '../lib/questions-gen.ts';
import { shuffleOptions } from '../lib/selection.ts';

const heading = 'Myelination';
const body = {
  bullets: ['Glia wrap axons in myelin, a fatty sheath that speeds up impulses.', 'Schwann cells do this in the body; oligodendrocytes do it in the brain.'],
};
const source = sectionText({ heading, body });
const good: RawQuestion = {
  type: 'mcq', difficulty: 'easy', stem: 'What does the sheath around an axon do?',
  options: ['It speeds up impulses', 'It blocks all impulses', 'It stores used impulses', 'It copies each impulses'],
  correct: [0], explanation: 'Myelin is a fatty sheath that speeds up impulses.',
};
const card = { front: 'What wraps axons?', back: 'Myelin' };
const fails = (change: Partial<RawQuestion>, pattern: RegExp) => assert.match(checkQuestion({ ...good, ...change }, source).join(' '), pattern);

test('a good question and card pass', () => {
  assert.deepEqual(checkQuestion(good, source), []);
  assert.deepEqual(checkCard(card, source), []);
});

test('options: four different ones, correct indices in range', () => {
  fails({ options: good.options.slice(0, 3) }, /4 different/);
  fails({ options: [good.options[0], good.options[0], good.options[1], good.options[2]] }, /4 different/);
  fails({ correct: [4] }, /exactly one/);
  fails({ correct: [0, 1] }, /exactly one/);
  fails({ type: 'multi', correct: [0] }, /2 or 3/);
  fails({ type: 'multi', correct: [1, 1] }, /2 or 3/);
  assert.deepEqual(checkQuestion({ ...good, type: 'multi', correct: [0, 1] }, source), []);
});

test('options: length within 15% of the average and one grammatical shape', () => {
  fails({ options: ['It speeds up impulses', 'It blocks', 'It stores used impulses', 'It copies each impulses'] }, /15%/);
  fails({ options: ['It speeds up impulses', 'It blocks all impulses.', 'It stores used impulses', 'It copies each impulses'] }, /grammatical shape/);
  fails({ options: ['It speeds up impulses', 'To block all of impulses', 'It stores used impulses', 'It copies each impulses'] }, /grammatical shape/);
});

test('no give-aways: absolutes only in distractors, or a stem word only in the answer', () => {
  fails({ options: ['It speeds up impulses', 'It never sends impulses', 'It stores used impulses', 'It copies each impulses'] }, /always, never or only/);
  assert.deepEqual(checkQuestion({ ...good, options: ['It only speeds impulses', 'It never sends impulses', 'It stores used impulses', 'It copies each impulses'] }, source), []);
  fails({ stem: 'What speeds an impulse along an axon?' }, /only in the correct option: speed/);
});

test('a difficulty tag, an explanation and support in the section are required', () => {
  fails({ difficulty: 'extreme' as never }, /difficulty/);
  fails({ explanation: ' ' }, /empty/);
  fails({ explanation: 'Golgi showed this in 1873.' }, /Golgi|1873/);
  assert.match(checkCard({ front: 'Who?', back: 'Golgi' }, source)[0], /Golgi/);
  assert.match(checkCard({ front: 'Myelin', back: 'myelin' }, source)[0], /different back/);
});

test('repeats are rejected, the request fits its schema, and a row carries ids and its source', () => {
  const { good: kept, bad } = sortItems({ questions: [good, good], flashcards: [card] }, source);
  assert.equal(kept.length, 2);
  assert.match(bad[0].reasons[0], /Repeats/);
  assert.equal(validate({ questions: [good], flashcards: [card] }, questionsRequest({ heading, body }).schema), true);
  const row = toRow({ ...good, type: 'multi', correct: [2, 0] }, { id: 's1', sourcePages: [4, 5] });
  assert.equal(row.correctAnswer, 'a,c');
  assert.deepEqual([row.difficulty, row.sourceRef], [1, { sectionId: 's1', pageNumber: 4 }]);
  assert.equal(toRow(card, { id: 's1', sourcePages: [4] }).options, null);
});

test('options are shuffled by the seed: the same seed gives the same order', () => {
  const q = [{ id: 'q1', options: [1, 2, 3, 4, 5, 6] }];
  assert.deepEqual(shuffleOptions(q, 'session-a'), shuffleOptions(q, 'session-a'));
  assert.notDeepEqual(shuffleOptions(q, 'session-a'), shuffleOptions(q, 'session-b'));
  assert.deepEqual([...shuffleOptions(q, 'session-a')[0].options].sort(), q[0].options);
});

// Needs migrations up to 0010. Runs in a transaction that is rolled back; the model is faked.
// Run: node --env-file=.env.local --test tests/questions-gen.test.ts
const url = process.env.DATABASE_URL;
test('a job saves passing items live, retries a failing one once and records what it drops', { skip: !url && 'DATABASE_URL not set' }, async () => {
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query('begin');
    const sql: Exec = async (t, v) => (await client.query(t, v)).rows;
    const userId = `q-test-${crypto.randomUUID()}`;
    await sql('insert into users (id) values ($1)', [userId]);
    const [s] = await sql(`insert into subjects (user_id, name) values ($1, 'S') returning id`, [userId]);
    const [c] = await sql(`insert into chapters (subject_id, title, order_index) values ($1, 'C', 0) returning id`, [s.id]);
    const [d] = await sql(`insert into documents (user_id, subject_id, chapter_id, title, blob_path, file_hash, pages, bytes)
      values ($1, $2, $3, 'D', 'p', 'h', 3, 1) returning id`, [userId, s.id, c.id]);
    const [notes] = await sql(`insert into generation_jobs (user_id, document_id, kind, total) values ($1, $2, 'notes', 1) returning id`, [userId, d.id]);
    await sql(`insert into note_sections (document_id, job_id, batch_number, position, heading, body, source_pages, status)
      values ($1, $2, 1, 1, $3, $4::jsonb, '{3}', 'approved')`, [d.id, notes.id, heading, JSON.stringify(body)]);

    const sections = await planQuestions(sql, userId, d.id as string);
    assert.equal(sections.length, 1);
    assert.deepEqual(await planQuestions(sql, 'someone-else', d.id as string), []);
    const answers = [
      { questions: [good, { ...good, stem: 'Another?', correct: [9] }], flashcards: [card] },
      { questions: [{ ...good, stem: 'Still bad?', correct: [9] }], flashcards: [] },
    ];
    let calls = 0;
    const send = (async () => answers[calls++]) as never;
    const id = (await createJob(sql, { userId, documentId: d.id as string, kind: 'questions', total: 1, params: { sections } }))!;
    assert.equal(await runNextBatch(sql, id, questionsHandler(sql, send)), 'finished');
    assert.equal(calls, 2);
    assert.equal((await getJob(sql, id))?.status, 'done');
    const rows = await sql('select type, status, source, source_ref, difficulty, options, correct_answer from questions where chapter_id = $1 order by legacy_id', [c.id]);
    assert.deepEqual(rows.map(r => [r.type, r.status, r.source]), [['mcq', 'approved', 'generated'], ['flashcard', 'approved', 'generated']]);
    assert.deepEqual(rows[0].source_ref, { sectionId: sections[0], pageNumber: 3 });
    assert.equal(rows[0].correct_answer, 'a');
    assert.equal(rows[1].options, null);
    const [batch] = await sql('select result from generation_batches where job_id = $1', [id]);
    const { dropped } = batch.result as { dropped: { reasons: string[] }[] };
    assert.equal(dropped.length, 1);
    assert.match(dropped[0].reasons[0], /exactly one/);
  } finally {
    await client.query('rollback').catch(() => undefined);
    client.release();
    await pool.end();
  }
});
