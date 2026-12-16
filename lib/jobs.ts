// Generation jobs: batch leases, saving, pausing. Pure of Next.js; SQL goes through an `Exec` so
// the same code runs on the Neon HTTP driver, on a Pool client in a rolled-back test, and in routes.
// Every state change is ONE statement, so it is atomic without an interactive transaction.
import { CoreError, type CoreErrorCode } from './core-client.ts';

export type Row = Record<string, unknown>;
export type Exec = (text: string, values?: unknown[]) => Promise<Row[]>;

export const LEASE_SECONDS = 300;
export const MAX_BAD_OUTPUT = 3;

// Pause (not fail) on these. Delay is used when the server sent no Retry-After.
const PAUSE_DELAY_MS: Partial<Record<CoreErrorCode, number>> = {
  approval_needed: 3600_000, gpu_busy: 120_000, queue_busy: 120_000,
  rate_limited: 60_000, engine_offline: 600_000, unreachable: 600_000,
  auth: 3600_000, disabled: 3600_000,
};
export function isPauseReason(code: string): boolean {
  return code in PAUSE_DELAY_MS;
}
export function retryDelayMs(error: CoreError): number {
  return error.retryAfterMs ?? PAUSE_DELAY_MS[error.code] ?? 60_000;
}

// A bad batch is tried again until it has failed MAX_BAD_OUTPUT times.
export function failsJob(badAttempts: number): boolean {
  return badAttempts >= MAX_BAD_OUTPUT;
}

export type Job = {
  id: string; userId: string; documentId: string | null; kind: string;
  status: 'queued' | 'running' | 'paused' | 'done' | 'failed';
  total: number; done: number; error: string | null; pauseReason: string | null;
  retryAfter: string | null; params: Record<string, unknown>;
};
const toJob = (r: Row): Job => ({
  id: r.id as string, userId: r.user_id as string, documentId: (r.document_id as string | null) ?? null, kind: r.kind as string,
  status: r.status as Job['status'], total: r.total as number, done: r.done as number, error: (r.error as string | null) ?? null,
  pauseReason: (r.pause_reason as string | null) ?? null,
  retryAfter: r.retry_after ? new Date(r.retry_after as string).toISOString() : null,
  params: (r.params as Record<string, unknown>) ?? {},
});

// Null when the lecture already has a job of this kind.
export async function createJob(sql: Exec, j: { userId: string; documentId: string | null; kind: string; total: number; params?: object }): Promise<string | null> {
  const rows = await sql(
    `with job as (
       insert into generation_jobs (user_id, document_id, kind, total, params)
       values ($1, $2, $3, $4, $5::jsonb) on conflict (document_id, kind) do nothing returning id),
     b as (
       insert into generation_batches (job_id, batch_number)
       select job.id, n from job, generate_series(1, $4::int) n)
     select id from job`,
    [j.userId, j.documentId, j.kind, j.total, JSON.stringify(j.params ?? {})],
  );
  return (rows[0]?.id as string | undefined) ?? null;
}

export async function getJob(sql: Exec, id: string): Promise<Job | null> {
  const rows = await sql(`select * from generation_jobs where id = $1`, [id]);
  return rows[0] ? toJob(rows[0]) : null;
}

// One atomic UPDATE: of two callers claiming the same batch at once, only one gets a row.
// An expired lease counts as free, so a crashed worker's batch is picked up again.
// The caller needs the returned token to save or release.
export async function claimBatch(sql: Exec, jobId: string, batchNumber: number): Promise<{ token: string; attempts: number } | null> {
  const rows = await sql(
    `update generation_batches set status = 'running', lease_until = now() + make_interval(secs => $3), lease_token = gen_random_uuid()
     where job_id = $1 and batch_number = $2 and (status = 'pending' or (status = 'running' and lease_until < now()))
     returning lease_token, attempts`,
    [jobId, batchNumber, LEASE_SECONDS],
  );
  return rows[0] ? { token: rows[0].lease_token as string, attempts: rows[0].attempts as number } : null;
}

// The lowest batch that is free to claim (pending, or running under an expired lease).
export async function nextBatchNumber(sql: Exec, jobId: string): Promise<number | null> {
  const rows = await sql(
    `select min(batch_number) as n from generation_batches
     where job_id = $1 and (status = 'pending' or (status = 'running' and lease_until < now()))`,
    [jobId],
  );
  return (rows[0]?.n as number | null) ?? null;
}

// ONE statement (one transaction): the batch must still be running under the caller's unexpired lease.
// Writes the result, marks it done and bumps jobs.done. Returns false for an expired lease or a repeat save.
// A result with `sections` (notes) or `questions`; both are live at once is written out by the same statement.
export async function saveBatch(sql: Exec, jobId: string, batchNumber: number, token: string, result: unknown): Promise<boolean> {
  const rows = await sql(
    `with b as (
       update generation_batches set status = 'done', result = $4::jsonb, lease_until = null
       where job_id = $1 and batch_number = $2 and status = 'running' and lease_token = $3 and lease_until > now()
       returning job_id),
     j as (
       update generation_jobs set done = done + 1, updated_at = now(),
         status = case when done + 1 >= total then 'done' else 'running' end,
         pause_reason = null, retry_after = null
       where id in (select job_id from b) and status in ('queued', 'running')
       returning id, document_id),
     n as (
       insert into note_sections (document_id, job_id, batch_number, position, heading, body, source_pages, check_flag, check_reason)
       select j.document_id, j.id, $2, s.position, s.value->>'heading',
         jsonb_build_object('paragraphs', s.value->'paragraphs', 'bullets', s.value->'bullets', 'keyTerms', s.value->'keyTerms', 'tables', s.value->'tables'),
         array(select p::int from jsonb_array_elements_text(s.value->'sourcePages') p), (s.value->>'checkFlag')::boolean, s.value->>'checkReason'
       from j, jsonb_array_elements(coalesce($4::jsonb->'sections', '[]'::jsonb)) with ordinality as s(value, position)
       where j.document_id is not null
       on conflict (job_id, batch_number, position) do nothing),
     q as (
       insert into questions (chapter_id, legacy_id, type, prompt, options, correct_answer, explanation, difficulty, status, source, source_ref)
       select d.chapter_id, 'gen:' || j.id || ':' || ($2::int) || ':' || s.position, s.value->>'type', s.value->>'prompt',
         nullif(s.value->'options', 'null'::jsonb), s.value->>'correctAnswer', s.value->>'explanation',
         (s.value->>'difficulty')::smallint, 'approved', 'generated', s.value->'sourceRef'
       from j join documents d on d.id = j.document_id,
         jsonb_array_elements(coalesce($4::jsonb->'questions', '[]'::jsonb)) with ordinality as s(value, position)
       where d.chapter_id is not null
       on conflict (chapter_id, legacy_id) do nothing)
     select id from j`,
    [jobId, batchNumber, token, JSON.stringify(result ?? null)],
  );
  return rows.length > 0;
}

// Gives the batch back under the caller's lease. A bad answer counts as an attempt.
// Returns 'failed' when the batch ran out of attempts (the job fails with it), 'released' otherwise, 'lost' if the lease was not the caller's.
export async function releaseBatch(sql: Exec, jobId: string, batchNumber: number, token: string, bad: boolean, error?: string): Promise<'released' | 'failed' | 'lost'> {
  const rows = await sql(
    `update generation_batches set attempts = attempts + $4::int, lease_until = null, lease_token = null,
       status = case when attempts + $4::int >= $5 then 'failed' else 'pending' end
     where job_id = $1 and batch_number = $2 and lease_token = $3 and status = 'running'
     returning status`,
    [jobId, batchNumber, token, bad ? 1 : 0, MAX_BAD_OUTPUT],
  );
  if (!rows[0]) return 'lost';
  if (rows[0].status === 'failed') {
    await sql(`update generation_jobs set status = 'failed', error = $2, updated_at = now() where id = $1 and status in ('queued', 'running')`,
      [jobId, (error ?? 'The model kept returning something unusable.').slice(0, 300)]);
    return 'failed';
  }
  return 'released';
}

export async function pauseJob(sql: Exec, jobId: string, reason: string, retryAfterMs: number): Promise<void> {
  await sql(
    `update generation_jobs set status = 'paused', pause_reason = $2, retry_after = now() + make_interval(secs => $3), updated_at = now()
     where id = $1 and status in ('queued', 'running')`,
    [jobId, reason, retryAfterMs / 1000],
  );
}

// Paused to queued. `onlyDue`: the backup cron waits for retry_after, the Resume button does not.
export async function resumeJob(sql: Exec, jobId: string, onlyDue = false): Promise<boolean> {
  const rows = await sql(
    `update generation_jobs set status = 'queued', pause_reason = null, retry_after = null, updated_at = now()
     where id = $1 and status = 'paused' and ($2::boolean = false or retry_after is null or retry_after <= now()) returning id`,
    [jobId, onlyDue],
  );
  return rows.length > 0;
}

// A failed job starts again where it stopped: its bad batch gets fresh attempts.
export async function retryJob(sql: Exec, jobId: string): Promise<boolean> {
  const rows = await sql(
    `with j as (update generation_jobs set status = 'queued', error = null, updated_at = now() where id = $1 and status = 'failed' returning id),
     b as (update generation_batches g set status = 'pending', attempts = 0, lease_until = null, lease_token = null
       from j where g.job_id = j.id and g.status <> 'done')
     select id from j`,
    [jobId],
  );
  return rows.length > 0;
}

// No batch left to run: stop the job with a reason. Batches that were running are given up.
export async function cancelJob(sql: Exec, jobId: string): Promise<boolean> {
  const rows = await sql(
    `update generation_jobs set status = 'failed', error = 'Cancelled.', updated_at = now()
     where id = $1 and status in ('queued', 'running', 'paused') returning id`,
    [jobId],
  );
  await sql(`update generation_batches set status = 'pending', lease_until = null, lease_token = null where job_id = $1 and status = 'running'`, [jobId]);
  return rows.length > 0;
}

// Jobs the backup cron may touch: queued, running (a crashed worker leaves it so), or paused with the wait over.
export async function openJobIds(sql: Exec): Promise<string[]> {
  const rows = await sql(
    `select id from generation_jobs
     where status in ('queued', 'running') or (status = 'paused' and (retry_after is null or retry_after <= now()))
     order by created_at`,
  );
  return rows.map(r => r.id as string);
}

export type Handler = (job: Job, batchNumber: number) => Promise<unknown>;
export type StepResult = 'saved' | 'finished' | 'paused' | 'failed' | 'idle' | 'stopped';

// Claim one batch, run the handler, save or pause. 'idle': nothing to claim right now (another worker holds the rest).
export async function runNextBatch(sql: Exec, jobId: string, handler: Handler): Promise<StepResult> {
  const job = await getJob(sql, jobId);
  if (!job || (job.status !== 'queued' && job.status !== 'running')) return 'stopped';
  // One batch of a job at a time: a second trigger waits while a lease is live.
  const live = await sql(`select 1 from generation_batches where job_id = $1 and status = 'running' and lease_until >= now()`, [jobId]);
  if (live.length) return 'idle';
  const number = await nextBatchNumber(sql, jobId);
  const claim = number === null ? null : await claimBatch(sql, jobId, number);
  if (number === null || !claim) return 'idle';
  if (job.status === 'queued') await sql(`update generation_jobs set status = 'running', updated_at = now() where id = $1 and status = 'queued'`, [jobId]);
  try {
    const result = await handler(job, number);
    if (!(await saveBatch(sql, jobId, number, claim.token, result))) return 'idle'; // the lease ran out: another worker owns it now
    return (await getJob(sql, jobId))?.status === 'done' ? 'finished' : 'saved';
  } catch (e) {
    if (e instanceof CoreError && isPauseReason(e.code)) {
      await releaseBatch(sql, jobId, number, claim.token, false);
      await pauseJob(sql, jobId, e.code, retryDelayMs(e));
      return 'paused';
    }
    const out = await releaseBatch(sql, jobId, number, claim.token, true, e instanceof CoreError ? e.message : undefined);
    return out === 'failed' ? 'failed' : 'saved'; // a retry is queued: keep going
  }
}
