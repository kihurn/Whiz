import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { Pool } from '@neondatabase/serverless';
import type { Exec } from '../lib/jobs.ts';
import { cleanQuestionEdit, findSection, rejectDraft, saveQuestion, setQuestionStatus, type ReviewSection } from '../lib/question-review.ts';

// Drafts must never reach a learner: every read of `questions` asks for approved rows.
test('every learner query on questions filters to approved', () => {
  const root = new URL('../', import.meta.url);
  const exempt = [
    'lib/question-review.ts', // the owner's review reads drafts
    'lib/notes-db.ts', // deleting a lecture asks whether a stage keeps anything
  ];
  let checked = 0;
  for (const folder of ['lib', 'app', 'components']) {
    for (const name of readdirSync(new URL(folder, root), { recursive: true, encoding: 'utf8' })) {
      const file = `${folder}/${name.replaceAll('\\', '/')}`;
      if (!/\.tsx?$/.test(file) || exempt.includes(file)) continue;
      // Each template literal is one statement.
      for (const sql of readFileSync(new URL(file, root), 'utf8').match(/`[^`]*`/g) ?? []) {
        if (!/\b(from|join)\s+questions\b/.test(sql)) continue;
        assert.match(sql, /\bq\.status = 'approved'/, `${file}: ${sql}`);
        checked++;
      }
    }
  }
  assert.ok(checked >= 5, `only ${checked} queries found`);
});

const section = (id: string, sourcePages: number[], approved: boolean) =>
  ({ id, sourcePages, approved, heading: id, paragraphs: [], bullets: [], keyTerms: [], tables: [] }) satisfies ReviewSection;

test('a source resolves by section, then by page, else not at all', () => {
  const sections = [section('draft', [2], false), section('new', [2, 3], true)];
  assert.equal(findSection(sections, { sectionId: 'draft', pageNumber: 2 })?.id, 'draft');
  assert.equal(findSection(sections, { sectionId: 'gone', pageNumber: 2 })?.id, 'new');
  assert.equal(findSection(sections, { sectionId: 'gone', pageNumber: 9 }), null);
  assert.equal(findSection(sections, null), null);
});

test('an edit keeps the option ids and a correct answer the type allows', () => {
  const stored = { type: 'mcq', options: [{ id: 'a' }, { id: 'b' }] };
  const edit = { prompt: ' P ', explanation: '', difficulty: 3, options: [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }], answer: 'b' };
  assert.equal(cleanQuestionEdit(stored, edit)?.prompt, 'P');
  assert.equal(cleanQuestionEdit(stored, { ...edit, answer: 'a,b' }), null);
  assert.equal(cleanQuestionEdit({ ...stored, type: 'multi' }, { ...edit, answer: 'b,a' })?.answer, 'a,b');
  assert.equal(cleanQuestionEdit(stored, { ...edit, answer: 'z' }), null);
  assert.equal(cleanQuestionEdit(stored, { ...edit, options: [{ id: 'a', text: 'x' }] }), null);
  assert.equal(cleanQuestionEdit(stored, { ...edit, difficulty: 4 }), null);
  assert.equal(cleanQuestionEdit({ type: 'flashcard', options: null }, { ...edit, answer: 'Myelin' })?.answer, 'Myelin');
});

// Needs migrations up to 0009. Runs in a transaction that is rolled back.
const url = process.env.DATABASE_URL;
test('only the owner of the lecture can approve, edit or reject', { skip: !url && 'DATABASE_URL not set' }, async () => {
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query('begin');
    const sql: Exec = async (t, v) => (await client.query(t, v)).rows;
    const userId = `r-test-${crypto.randomUUID()}`;
    await sql('insert into users (id) values ($1)', [userId]);
    const [s] = await sql(`insert into subjects (user_id, name) values ($1, 'S') returning id`, [userId]);
    const [c] = await sql(`insert into chapters (subject_id, title, order_index) values ($1, 'C', 0) returning id`, [s.id]);
    await sql(`insert into documents (user_id, subject_id, chapter_id, title, blob_path, file_hash, pages, bytes)
      values ($1, $2, $3, 'D', 'p', 'h', 3, 1)`, [userId, s.id, c.id]);
    const [q] = await sql(`insert into questions (chapter_id, type, prompt, correct_answer, difficulty, status, source)
      values ($1, 'flashcard', 'front', 'back', 2, 'draft', 'generated') returning id`, [c.id]);
    const id = q.id as string;
    const edit = { prompt: 'New front', explanation: '', difficulty: 2, answer: 'New back' };
    assert.equal(await setQuestionStatus(sql, 'someone-else', id, 'approved'), false);
    assert.equal(await saveQuestion(sql, 'someone-else', id, edit), false);
    assert.equal(await rejectDraft(sql, 'someone-else', id), false);
    assert.equal(await saveQuestion(sql, userId, id, edit), true);
    assert.equal(await setQuestionStatus(sql, userId, id, 'approved'), true);
    assert.equal(await rejectDraft(sql, userId, id), false); // approved: not a draft
    assert.equal(await setQuestionStatus(sql, userId, id, 'draft'), true);
    assert.equal(await rejectDraft(sql, userId, id), true);
  } finally {
    await client.query('rollback').catch(() => undefined);
    client.release();
    await pool.end();
  }
});
