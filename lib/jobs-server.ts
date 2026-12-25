import 'server-only';
import { Pool } from '@neondatabase/serverless';
import { databaseUrl, db } from './db';
import { getJob, openJobIds, resumeJob, runNextBatch, type Exec, type Handler } from './jobs';
import { startNotesJobs, startQuestionJobs } from './jobs-chain';
import { notesHandler } from './notes-gen';
import { questionsHandler } from './questions-gen';

export const exec: Exec = async (text, values = []) => (await db().query(text, values)) as Record<string, unknown>[];

// All of the statements or none. The HTTP driver cannot hold a transaction open, so this uses one connection.
export async function inTransaction<T extends object>(work: (sql: Exec) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: databaseUrl(), max: 1 });
  try {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const result = await work(async (text, values = []) => (await client.query(text, values)).rows);
      await client.query('ok' in result && result.ok === false ? 'rollback' : 'commit');
      return result;
    } catch (error) {
      await client.query('rollback').catch(() => {}); // the first error is the one to report
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

// Per job kind.
const handlers: Record<string, Handler> = { notes: notesHandler(exec), questions: questionsHandler(exec) };

// Creates whatever any shared lecture is waiting for. The caller has checked who is asking.
export async function ensureJobs(userId: string): Promise<void> {
  await startNotesJobs(exec, userId);
  await startQuestionJobs(exec);
}

const BUDGET_MS = 250_000;

// Runs one job's batches one after another until it finishes, pauses, hits maxBatches, or the time is up.
export async function runJob(jobId: string, until: number, maxBatches = Infinity): Promise<string> {
  const job = await getJob(exec, jobId);
  const handler = job && handlers[job.kind];
  if (!job || !handler) return 'stopped';
  let state = 'saved';
  let count = 0;
  // A batch may take up to 240 s, so stop starting new ones once little time is left.
  while (Date.now() < until && state === 'saved' && count < maxBatches) {
    state = await runNextBatch(exec, jobId, handler);
    count++;
  }
  if (state === 'finished' && job.kind === 'notes') await startQuestionJobs(exec); // the next link of the chain
  return state;
}

// With no id: the backup path. Wakes paused jobs whose wait is over, then works through open jobs.
export async function runOpenJobs(): Promise<{ jobs: number }> {
  const until = Date.now() + BUDGET_MS;
  await startQuestionJobs(exec); // heals a chain cut between finishing and queuing
  const ids = await openJobIds(exec);
  for (const id of ids) {
    await resumeJob(exec, id, true);
    if (Date.now() >= until) break;
    await runJob(id, until);
  }
  return { jobs: ids.length };
}
export { BUDGET_MS };
