import { getOwner } from '@/lib/auth/server';
import { BUDGET_MS, exec, runJob, runOpenJobs } from '@/lib/jobs-server';
import { generatorEnabled, mayGenerate } from '@/lib/core-client';
import { getJob, resumeJob } from '@/lib/jobs';
import { isUuid } from '@/lib/db';
import { cronAuthorized } from '@/lib/remind';
import { sameHost } from '@/lib/study';

export const maxDuration = 300;

// proxy.ts lets this path through, so it checks itself: the cron secret, or (POST only) the owner's session.
// GET is the daily backup from Vercel cron: no job id means "wake every job that can run".
async function handle(request: Request, viaCron: boolean) {
  if (!generatorEnabled()) return Response.json({ error: 'off' }, { status: 503 });
  if (!viaCron) {
    if (!sameHost(request.headers.get('origin'), request.headers.get('host'), request.headers.get('x-forwarded-host'))) return new Response(null, { status: 403 });
    const owner = await getOwner();
    if (!owner || !mayGenerate(owner.email)) return new Response(null, { status: 401 });
  }
  const id = (await request.json().catch(() => null) as { jobId?: unknown } | null)?.jobId ?? new URL(request.url).searchParams.get('job');
  if (id === null || id === undefined) {
    return viaCron ? Response.json(await runOpenJobs()) : new Response(null, { status: 400 });
  }
  if (!isUuid(id)) return new Response(null, { status: 400 });
  await resumeJob(exec, id, true);
  const state = await runJob(id, Date.now() + BUDGET_MS, viaCron ? Infinity : 1);
  const job = await getJob(exec, id);
  return Response.json({ state, status: job?.status ?? null, done: job?.done ?? 0, total: job?.total ?? 0 });
}

export async function GET(request: Request) {
  if (!cronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) return new Response(null, { status: 401 });
  return handle(request, true);
}

export async function POST(request: Request) {
  return handle(request, cronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET));
}
