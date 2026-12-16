import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '@neondatabase/serverless';
import { startNotesJobs, startQuestionJobs } from '../lib/jobs-chain.ts';
import type { Exec } from '../lib/jobs.ts';
import { cleanEdit, deleteSection, loadNotes, loadSection, removeDocumentRows, saveSection } from '../lib/notes-sections.ts';

test('cleanEdit bounds what the browser sends', () => {
  assert.deepEqual(cleanEdit({ heading: ' H ', paragraphs: [' a ', ''], bullets: [], keyTerms: [{ term: 't', definition: 'd' }, { term: ' ', definition: 'x' }] }),
    { heading: 'H', paragraphs: ['a'], bullets: [], keyTerms: [{ term: 't', definition: 'd' }] });
  for (const bad of [null, { heading: '', paragraphs: [], bullets: [], keyTerms: [] }, { heading: 'h', paragraphs: 'x', bullets: [], keyTerms: [] }]) assert.equal(cleanEdit(bad), null);
});

// Needs a database with migrations up to 0010. Each test runs in a transaction that is rolled back.
// Run: node --env-file=.env.local --test tests/notes-sections.test.ts
const url = process.env.DATABASE_URL;
const dbTest = (name: string, fn: (sql: Exec, userId: string, documentId: string, chapterId: string) => Promise<void>) =>
  test(name, { skip: !url && 'DATABASE_URL not set' }, async () => {
    const pool = new Pool({ connectionString: url });
    const client = await pool.connect();
    try {
      await client.query('begin');
      const sql: Exec = async (t, v) => (await client.query(t, v)).rows;
      const u = `sections-test-${crypto.randomUUID()}`;
      await sql('insert into users (id) values ($1)', [u]);
      const [s] = await sql(`insert into subjects (user_id, name) values ($1, 'S') returning id`, [u]);
      const [c] = await sql(`insert into chapters (subject_id, title, order_index) values ($1, 'C', 0) returning id`, [s.id]);
      const [d] = await sql(
        `insert into documents (user_id, subject_id, chapter_id, title, blob_path, file_hash, pages, bytes)
         values ($1, $2, $3, 't', 'p', 'h', 1, 1) returning id`, [u, s.id, c.id]);
      await sql(`insert into note_pages (document_id, page_no, text, source, quality) values
        ($1, 1, 'Myelin is the fatty sheath that covers the axons of some neurons and speeds up impulses.', 'layer', 1)`, [d.id]);
      await fn(sql, u, d.id as string, c.id as string);
    } finally {
      await client.query('rollback').catch(() => undefined);
      client.release();
      await pool.end();
    }
  });

const jobs = (sql: Exec, documentId: string) => sql('select id, kind, status from generation_jobs where document_id = $1 order by kind', [documentId]);
const addSection = async (sql: Exec, documentId: string, jobId: unknown) => (await sql(
  `insert into note_sections (document_id, job_id, batch_number, position, heading, body, source_pages)
   values ($1, $2, 1, 1, 'Myelin', '{"bullets":["b"]}'::jsonb, '{1}') returning id`, [documentId, jobId]))[0].id as string;

dbTest('the chain: notes once the lecture is read, questions once the notes are done, never twice', async (sql, u, doc) => {
  await startNotesJobs(sql, u);
  assert.deepEqual(await jobs(sql, doc), []); // not read to the end yet
  await sql('update documents set reviewed = true where id = $1', [doc]);
  await startNotesJobs(sql, u);
  await startNotesJobs(sql, u);
  const [notes, ...more] = await jobs(sql, doc);
  assert.deepEqual([notes.kind, more.length], ['notes', 0]);
  await startQuestionJobs(sql);
  assert.equal((await jobs(sql, doc)).length, 1); // the notes are not done
  await addSection(sql, doc, notes.id);
  await sql(`update generation_jobs set status = 'done' where id = $1`, [notes.id]);
  await startQuestionJobs(sql);
  await startQuestionJobs(sql);
  assert.deepEqual((await jobs(sql, doc)).map(j => j.kind), ['notes', 'questions']);
});

dbTest('sections are live at once and shared; edits and deletes update them', async (sql, u, doc) => {
  const [job] = await sql(`insert into generation_jobs (user_id, document_id, kind, total) values ($1, $2, 'notes', 1) returning id`, [u, doc]);
  const id = await addSection(sql, doc, job.id);
  assert.deepEqual((await loadNotes(sql, doc)).map(s => s.heading), ['Myelin']);
  assert.equal((await loadSection(sql, id, 1))?.section.heading, 'Myelin');
  assert.equal(await loadSection(sql, id, 2), null);
  const edit = { heading: 'New', paragraphs: [], bullets: ['x'], keyTerms: [] };
  assert.equal(await saveSection(sql, doc, id, edit), true);
  assert.equal(await deleteSection(sql, doc, id), true);
  assert.deepEqual(await loadNotes(sql, doc), []);
});

const addQuestion = async (sql: Exec, chapterId: string, legacyId: string) => (await sql(
  `insert into questions (chapter_id, legacy_id, type, prompt, correct_answer, difficulty, source)
   values ($1, $2, 'flashcard', 'front', 'back', 2, 'generated') returning id`, [chapterId, legacyId]))[0].id as string;
const exists = async (sql: Exec, table: 'chapters' | 'questions', id: string) => (await sql(`select 1 from ${table} where id = $1`, [id])).length > 0;

dbTest('deleting a lecture takes its unanswered generated questions and its stage with it', async (sql, _u, doc, chapter) => {
  const q = await addQuestion(sql, chapter, 'a');
  assert.deepEqual(await removeDocumentRows(sql, doc), { deleted: true, chapterKept: false });
  assert.deepEqual([await exists(sql, 'chapters', chapter), await exists(sql, 'questions', q)], [false, false]);
});

dbTest('an answered question keeps the stage; the unanswered ones still go', async (sql, u, doc, chapter) => {
  const answered = await addQuestion(sql, chapter, 'a');
  const other = await addQuestion(sql, chapter, 'b');
  const [session] = await sql(`insert into quiz_sessions (user_id, subject_id, chapter_id, kind, started_at)
     select $1, subject_id, id, 'stage', now() from chapters where id = $2 returning id`, [u, chapter]);
  await sql(`insert into attempts (session_id, question_id, answer, is_correct, time_taken_ms) values ($1, $2, 'x', true, 1)`, [session.id, answered]);
  assert.deepEqual(await removeDocumentRows(sql, doc), { deleted: true, chapterKept: true });
  assert.deepEqual([await exists(sql, 'questions', answered), await exists(sql, 'questions', other)], [true, false]);
});

dbTest('removeLectureAndStage drops an empty stage and re-indexes remaining stages sequentially', async (sql, u, doc, chapter) => {
  const { removeLectureAndStage } = await import('../lib/notes-sections.ts');
  const [{ subject_id: subjectId }] = await sql('select subject_id from chapters where id = $1', [chapter]);
  const [c2] = await sql(`insert into chapters (subject_id, title, order_index) values ($1, 'Stage 2', 1) returning id`, [subjectId]);
  const [c3] = await sql(`insert into chapters (subject_id, title, order_index) values ($1, 'Stage 3', 2) returning id`, [subjectId]);
  assert.deepEqual(await removeLectureAndStage(sql, doc), { deleted: true, subjectId: subjectId as string });
  assert.equal(await exists(sql, 'chapters', chapter), false);
  const remaining = await sql('select id, order_index from chapters where subject_id = $1 order by order_index', [subjectId]);
  assert.deepEqual(remaining.map(r => [r.id, r.order_index]), [[c2.id, 0], [c3.id, 1]]);
});
