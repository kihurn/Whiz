import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '@neondatabase/serverless';
import { CoreError } from '../lib/core-client.ts';
import {
  cancelJob, claimBatch, createJob, failsJob, getJob, isPauseReason, nextBatchNumber, openJobIds, pauseJob,
  releaseBatch, resumeJob, retryDelayMs, runNextBatch, saveBatch, type Exec,
} from '../lib/jobs.ts';
import { latestJobs, notesHandler, planNotes } from '../lib/notes-gen.ts';

test('pause reasons pause, bad output does not', () => {
  for (const r of ['approval_needed', 'gpu_busy', 'queue_busy', 'rate_limited', 'engine_offline', 'unreachable']) assert.equal(isPauseReason(r), true, r);
  assert.equal(isPauseReason('bad_output'), false);
});

test('retry delay respects Retry-After, else a default', () => {
  assert.equal(retryDelayMs(new CoreError('rate_limited', 30_000)), 30_000);
  assert.equal(retryDelayMs(new CoreError('rate_limited')), 60_000);
  assert.ok(retryDelayMs(new CoreError('engine_offline')) >= 60_000);
});

test('a job fails only after 3 bad outputs', () => {
  assert.deepEqual([0, 1, 2, 3].map(failsJob), [false, false, false, true]);
});

// The SQL tests need a database with migrations up to 0007. Each runs in a transaction that is rolled back.
// Run: node --env-file=.env.local --test tests/jobs.test.ts
const url = process.env.DATABASE_URL;
const dbTest = (name: string, fn: (sql: Exec, userId: string) => Promise<void>) =>
  test(name, { skip: !url && 'DATABASE_URL not set' }, async () => {
    const pool = new Pool({ connectionString: url });
    const client = await pool.connect();
    try {
      await client.query('begin');
      const sql: Exec = async (t, v) => (await client.query(t, v)).rows;
      const userId = `jobs-test-${crypto.randomUUID()}`;
      await client.query('insert into users (id) values ($1)', [userId]);
      await fn(sql, userId);
    } finally {
      await client.query('rollback').catch(() => undefined);
      client.release();
      await pool.end();
    }
  });
const make = async (sql: Exec, userId: string, total = 3) => (await createJob(sql, { userId, documentId: null, kind: 'test', total, params: { a: 1 } }))!;
const expire = (sql: Exec, id: string, n: number) =>
  sql(`update generation_batches set lease_until = now() - interval '1 second' where job_id = $1 and batch_number = $2`, [id, n]);

dbTest('createJob makes one pending batch per number', async (sql, u) => {
  const id = await make(sql, u, 3);
  const job = await getJob(sql, id);
  assert.deepEqual([job?.status, job?.total, job?.done, job?.params], ['queued', 3, 0, { a: 1 }]);
  const rows = await sql(`select batch_number, status from generation_batches where job_id = $1 order by 1`, [id]);
  assert.deepEqual(rows.map(r => [r.batch_number, r.status]), [[1, 'pending'], [2, 'pending'], [3, 'pending']]);
});

dbTest('the same batch triggered twice at once: only one claims', async (sql, u) => {
  const id = await make(sql, u);
  const claims = await Promise.all([claimBatch(sql, id, 1), claimBatch(sql, id, 1)]);
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal(await nextBatchNumber(sql, id), 2);
});

dbTest('retry after a crash: an expired lease can be claimed again, the old holder cannot save', async (sql, u) => {
  const id = await make(sql, u, 1);
  const first = (await claimBatch(sql, id, 1))!;
  assert.equal(await claimBatch(sql, id, 1), null); // still leased
  await expire(sql, id, 1); // the worker crashed
  assert.equal(await nextBatchNumber(sql, id), 1);
  const second = (await claimBatch(sql, id, 1))!;
  assert.notEqual(second.token, first.token);
  assert.equal(await saveBatch(sql, id, 1, first.token, { late: true }), false);
  assert.equal(await saveBatch(sql, id, 1, second.token, { ok: true }), true);
  assert.equal((await getJob(sql, id))?.status, 'done');
});

dbTest('an expired lease cannot save even when nobody else claimed', async (sql, u) => {
  const id = await make(sql, u, 2);
  const c = (await claimBatch(sql, id, 1))!;
  await expire(sql, id, 1);
  assert.equal(await saveBatch(sql, id, 1, c.token, {}), false);
  assert.equal((await getJob(sql, id))?.done, 0);
});

dbTest('double save is a no-op and done counts once', async (sql, u) => {
  const id = await make(sql, u, 2);
  const c = (await claimBatch(sql, id, 1))!;
  assert.equal(await saveBatch(sql, id, 1, c.token, { n: 1 }), true);
  assert.equal(await saveBatch(sql, id, 1, c.token, { n: 2 }), false);
  const job = await getJob(sql, id);
  assert.deepEqual([job?.done, job?.status], [1, 'running']);
  const [row] = await sql(`select result from generation_batches where job_id = $1 and batch_number = 1`, [id]);
  assert.deepEqual(row.result, { n: 1 });
});

dbTest('a wrong token cannot save', async (sql, u) => {
  const id = await make(sql, u, 1);
  await claimBatch(sql, id, 1);
  assert.equal(await saveBatch(sql, id, 1, crypto.randomUUID(), {}), false);
});

dbTest('pause then resume; the backup waits for retry_after', async (sql, u) => {
  const id = await make(sql, u, 2);
  await pauseJob(sql, id, 'rate_limited', 60_000);
  let job = (await getJob(sql, id))!;
  assert.deepEqual([job.status, job.pauseReason], ['paused', 'rate_limited']);
  assert.ok(job.retryAfter);
  assert.equal(await resumeJob(sql, id, true), false); // not due yet
  assert.equal((await openJobIds(sql)).includes(id), false);
  await sql(`update generation_jobs set retry_after = now() - interval '1 second' where id = $1`, [id]);
  assert.equal((await openJobIds(sql)).includes(id), true);
  assert.equal(await resumeJob(sql, id, true), true);
  job = (await getJob(sql, id))!;
  assert.deepEqual([job.status, job.pauseReason, job.retryAfter], ['queued', null, null]);
  await pauseJob(sql, id, 'gpu_busy', 60_000);
  assert.equal(await resumeJob(sql, id), true); // the Resume button does not wait
});

dbTest('runNextBatch: saves, pauses on a pause reason, fails after 3 bad outputs', async (sql, u) => {
  const id = await make(sql, u, 2);
  assert.equal(await runNextBatch(sql, id, async (_j, n) => ({ n })), 'saved');
  assert.equal(await runNextBatch(sql, id, async () => { throw new CoreError('gpu_busy'); }), 'paused');
  let job = (await getJob(sql, id))!;
  assert.deepEqual([job.status, job.pauseReason, job.done], ['paused', 'gpu_busy', 1]);
  assert.equal(await runNextBatch(sql, id, async () => ({})), 'stopped'); // paused jobs do not run
  await resumeJob(sql, id);
  const bad = async () => { throw new CoreError('bad_output'); };
  assert.equal(await runNextBatch(sql, id, bad), 'saved');
  assert.equal(await runNextBatch(sql, id, bad), 'saved');
  assert.equal(await runNextBatch(sql, id, bad), 'failed');
  job = (await getJob(sql, id))!;
  assert.equal(job.status, 'failed');
  assert.ok(job.error);
  assert.equal(await runNextBatch(sql, id, async () => ({})), 'stopped');
});

dbTest('runNextBatch finishes the job on the last batch', async (sql, u) => {
  const id = await make(sql, u, 2);
  assert.equal(await runNextBatch(sql, id, async () => 1), 'saved');
  assert.equal(await runNextBatch(sql, id, async () => 2), 'finished');
  assert.equal(await runNextBatch(sql, id, async () => 3), 'stopped');
});

dbTest('cancel stops a job; release gives a batch back', async (sql, u) => {
  const id = await make(sql, u, 2);
  const c = (await claimBatch(sql, id, 1))!;
  assert.equal(await releaseBatch(sql, id, 1, c.token, false), 'released');
  assert.equal(await releaseBatch(sql, id, 1, c.token, false), 'lost');
  assert.equal(await cancelJob(sql, id), true);
  assert.equal((await getJob(sql, id))?.status, 'failed');
  assert.equal(await cancelJob(sql, id), false);
});

dbTest('notes: a second trigger waits, sections are saved once with the batch', async (sql, u) => {
  const [subject] = await sql(`insert into subjects (user_id, name) values ($1, 'Notes test') returning id`, [u]);
  const [doc] = await sql(
    `insert into documents (user_id, subject_id, title, blob_path, file_hash, pages, bytes) values ($1, $2, 't', 'p', 'h', 2, 1) returning id`,
    [u, subject.id],
  );
  const documentId = doc.id as string;
  await sql(
    `insert into note_pages (document_id, page_no, text, source, quality) values
     ($1, 2, 'Myelin is the fatty sheath that covers the axons of some neurons and speeds up impulses.', 'layer', 1)`,
    [documentId],
  );
  const groups = await planNotes(sql, u, documentId);
  assert.deepEqual(groups, [[2]]);
  assert.deepEqual(await planNotes(sql, 'somebody-else', documentId), []);
  const id = (await createJob(sql, { userId: u, documentId, kind: 'notes', total: 2, params: { groups: [...groups, ...groups] } }))!;
  const answer = {
    sections: [{ heading: 'Myelin', paragraphs: [], bullets: ['Myelin speeds up impulses.'], keyTerms: [], tables: [], sourcePages: [2] }],
  };
  const handler = notesHandler(sql, async <T>() => answer as T);
  const held = (await claimBatch(sql, id, 1))!;
  assert.equal(await runNextBatch(sql, id, handler), 'idle'); // batch 2 waits for batch 1
  await releaseBatch(sql, id, 1, held.token, false);
  assert.equal(await runNextBatch(sql, id, handler), 'saved');
  const rows = await sql(`select batch_number, position::int, heading, source_pages, check_flag, status, body from note_sections where job_id = $1`, [id]);
  assert.deepEqual(rows.map(r => [r.batch_number, r.position, r.heading, r.source_pages, r.check_flag, r.status]), [[1, 1, 'Myelin', [2], false, 'approved']]);
  assert.deepEqual((rows[0].body as { bullets: string[] }).bullets, ['Myelin speeds up impulses.']);
  assert.deepEqual((await latestJobs(sql, u)).map(j => [j.id, j.documentId, j.done, j.total]), [[id, documentId, 1, 2]]);
});
