import 'server-only';
import { db } from './db';
import { mayGenerate } from './core-client';
import { createJob, getJob, openJobIds, resumeJob, runNextBatch, type Exec, type Handler } from './jobs';
import { notesHandler } from './notes-gen';
import { questionsHandler } from './questions-gen';

export const exec: Exec = async (text, values = []) => (await db().query(text, values)) as Record<string, unknown>[];

// Per job kind.
const handlers: Record<string, Handler> = { notes: notesHandler(exec), questions: questionsHandler(exec) };

// Starting a job is for the owner only, and only while the generator is on.
export async function startJob(email: string, job: Parameters<typeof createJob>[1]): Promise<string | null> {
  return mayGenerate(email) ? createJob(exec, job) : null;
}

const BUDGET_MS = 250_000;

// Runs one job's batches one after another until it finishes, pauses or the time is up.
export async function runJob(jobId: string, until: number): Promise<string> {
  const job = await getJob(exec, jobId);
  const handler = job && handlers[job.kind];
  if (!job || !handler) return 'stopped';
  let state = 'saved';
  // A batch may take up to 240 s, so stop starting new ones once little time is left.
  while (Date.now() < until && (state === 'saved')) state = await runNextBatch(exec, jobId, handler);
  return state;
}

// With no id: the backup path. Wakes paused jobs whose wait is over, then works through open jobs.
export async function runOpenJobs(): Promise<{ jobs: number }> {
  const until = Date.now() + BUDGET_MS;
  const ids = await openJobIds(exec);
  for (const id of ids) {
    await resumeJob(exec, id, true);
    if (Date.now() >= until) break;
    await runJob(id, until);
  }
  return { jobs: ids.length };
}
export { BUDGET_MS };
