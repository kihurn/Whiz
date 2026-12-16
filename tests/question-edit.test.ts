import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { Pool } from '@neondatabase/serverless';
import type { Exec } from '../lib/jobs.ts';
import { cleanQuestionEdit, findSection, hideQuestion, listQuestions, saveQuestion } from '../lib/question-edit.ts';

// A removed question must never reach a learner: every read of `questions` asks for approved rows.
test('every learner query on questions filters to approved', () => {
  const root = new URL('../', import.meta.url);
  const exempt = ['lib/notes-sections.ts']; // deleting a lecture asks whether a stage keeps anything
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

test('findSection: by id, else by page, else nothing', () => {
  const sections = [{ id: 'a', sourcePages: [2] }, { id: 'b', sourcePages: [2, 3] }];
  assert.equal(findSection(sections, { sectionId: 'b', pageNumber: 2 })?.id, 'b');
  assert.equal(findSection(sections, { sectionId: 'gone', pageNumber: 3 })?.id, 'b');
  assert.equal(findSection(sections, { sectionId: 'gone', pageNumber: 9 }), null);
  assert.equal(findSection(sections, null), null);
});

test('cleanQuestionEdit holds an edit to the stored type and option ids', () => {
  const stored = { type: 'mcq', options: [{ id: 'a' }, { id: 'b' }] };
  const edit = { prompt: ' p ', explanation: '', difficulty: 2, options: [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }], answer: 'b' };
  assert.equal(cleanQuestionEdit(stored, edit)?.prompt, 'p');
  for (const bad of [{ answer: 'a,b' }, { answer: 'c' }, { difficulty: 4 }, { prompt: ' ' }, { options: [{ id: 'a', text: 'x' }] }]) {
    assert.equal(cleanQuestionEdit(stored, { ...edit, ...bad }), null, JSON.stringify(bad));
  }
});

const url = process.env.DATABASE_URL;
test('owner only: edit and remove a live question', { skip: !url && 'DATABASE_URL not set' }, async () => {
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query('begin');
    const sql: Exec = async (t, v) => (await client.query(t, v)).rows;
    const u = `question-test-${crypto.randomUUID()}`;
    await sql('insert into users (id) values ($1)', [u]);
    const [s] = await sql(`insert into subjects (user_id, name) values ($1, 'S') returning id`, [u]);
    const [c] = await sql(`insert into chapters (subject_id, title, order_index) values ($1, 'C', 0) returning id`, [s.id]);
    const [d] = await sql(`insert into documents (user_id, subject_id, chapter_id, title, blob_path, file_hash, pages, bytes)
      values ($1, $2, $3, 't', 'p', 'h', 1, 1) returning id`, [u, s.id, c.id]);
    const [q] = await sql(`insert into questions (chapter_id, legacy_id, type, prompt, correct_answer, difficulty, source)
      values ($1, 'g', 'flashcard', 'front', 'back', 2, 'generated') returning id`, [c.id]);
    const [doc, id] = [d.id as string, q.id as string];
    const edit = { prompt: 'new', explanation: '', difficulty: 2, options: null, answer: 'back' };
    assert.equal(await saveQuestion(sql, 'someone-else', id, edit), false);
    assert.equal(await saveQuestion(sql, u, id, edit), true);
    assert.deepEqual((await listQuestions(sql, u, doc)).map(x => x.prompt), ['new']);
    assert.equal(await hideQuestion(sql, 'someone-else', id), false);
    assert.equal(await hideQuestion(sql, u, id), true);
    assert.deepEqual(await listQuestions(sql, u, doc), []);
  } finally {
    await client.query('rollback').catch(() => undefined);
    client.release();
    await pool.end();
  }
});
