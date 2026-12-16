import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '@neondatabase/serverless';
import { createJob, type Exec } from '../lib/jobs.ts';
import { approveNotes, approvedNotes, approvedSection, cleanEdit, draftNotes, saveSection } from '../lib/notes-draft.ts';

const edit = { heading: ' Myelin ', paragraphs: ['One.', '  '], bullets: [], keyTerms: [{ term: 'Glia', definition: 'Support cells.' }, { term: '', definition: 'x' }] };

test('cleanEdit trims, drops empty lines and refuses junk', () => {
  assert.deepEqual(cleanEdit(edit), { heading: 'Myelin', paragraphs: ['One.'], bullets: [], keyTerms: [{ term: 'Glia', definition: 'Support cells.' }] });
  for (const bad of [null, { ...edit, heading: ' ' }, { ...edit, bullets: 'x' }, { ...edit, paragraphs: [1] }, { ...edit, keyTerms: [null] }]) assert.equal(cleanEdit(bad), null);
});

// Needs the database with migrations up to 0008; rolled back.
const url = process.env.DATABASE_URL;
test('notes: drafts stay with the owner until a finished job is approved', { skip: !url && 'DATABASE_URL not set' }, async () => {
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query('begin');
    const sql: Exec = async (t, v) => (await client.query(t, v)).rows;
    const u = `draft-test-${crypto.randomUUID()}`;
    await sql('insert into users (id) values ($1)', [u]);
    const [s] = await sql(`insert into subjects (user_id, name) values ($1, 'S') returning id`, [u]);
    const [d] = await sql(`insert into documents (user_id, subject_id, title, blob_path, file_hash, pages, bytes) values ($1, $2, 'L', 'p', 'h', 3, 1) returning id`, [u, s.id]);
    const doc = d.id as string;
    const write = async (heading: string, age: number) => {
      const job = await createJob(sql, { userId: u, documentId: doc, kind: 'notes', total: 1, params: {} });
      await sql(`update generation_jobs set created_at = now() - make_interval(mins => $2) where id = $1`, [job, age]);
      const [row] = await sql(
        `insert into note_sections (document_id, job_id, batch_number, position, heading, body, source_pages, check_flag, check_reason)
         values ($1, $2, 1, 0, $3, '{"paragraphs":["a"],"tables":[{"headers":["h"],"rows":[["c"]]}]}', '{2,3}', true, 'why') returning id`,
        [doc, job, heading]);
      return { job, id: row.id as string };
    };
    const status = (job: string, value: string) => sql('update generation_jobs set status = $2 where id = $1', [job, value]);

    const first = await write('First', 10);
    assert.deepEqual((await draftNotes(sql, u, doc)).sections.map(x => [x.heading, x.checkReason]), [['First', 'why']]);
    assert.equal(await approveNotes(sql, u, doc), false); // the job has not finished
    await status(first.job, 'done');
    assert.equal(await approveNotes(sql, 'someone-else', doc), false);
    assert.deepEqual(await approvedNotes(sql, u, doc), []);
    assert.equal(await approveNotes(sql, u, doc), true);
    assert.equal((await draftNotes(sql, u, doc)).approved, true);
    assert.equal((await approvedSection(sql, u, first.id, 3))?.section.heading, 'First');
    assert.equal(await approvedSection(sql, u, first.id, 1), null);
    assert.equal(await approvedSection(sql, 'someone-else', first.id, 3), null);
    assert.deepEqual(await approvedNotes(sql, 'someone-else', doc), []);

    const second = await write('Second', 1);
    assert.deepEqual((await approvedNotes(sql, u, doc)).map(x => x.heading), ['First']); // still shown while the new draft waits
    assert.equal((await draftNotes(sql, u, doc)).approved, false);
    assert.equal(await saveSection(sql, u, doc, first.id, cleanEdit(edit)!), false); // an older job's section
    assert.equal(await saveSection(sql, 'someone-else', doc, second.id, cleanEdit(edit)!), false);
    assert.equal(await saveSection(sql, u, doc, second.id, cleanEdit(edit)!), true);
    const [saved] = (await draftNotes(sql, u, doc)).sections;
    assert.deepEqual([saved.heading, saved.paragraphs, saved.tables.length, saved.checkReason], ['Myelin', ['One.'], 1, null]);
    await status(second.job, 'done');
    assert.equal(await approveNotes(sql, u, doc), true);
    assert.deepEqual((await approvedNotes(sql, u, doc)).map(x => x.heading), ['Myelin']);
  } finally {
    await client.query('rollback').catch(() => undefined);
    client.release();
    await pool.end();
  }
});
