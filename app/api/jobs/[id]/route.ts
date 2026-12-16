import { getOwner } from '@/lib/auth/server';
import { mayGenerate } from '@/lib/core-client';
import { isUuid } from '@/lib/db';
import { cancelJob, getJob, resumeJob } from '@/lib/jobs';
import { exec } from '@/lib/jobs-server';
import { sameHost } from '@/lib/study';

type Ctx = { params: Promise<{ id: string }> };

// Status of one job. Another owner's job is a 404.
export async function GET(_request: Request, { params }: Ctx) {
  const { id } = await params;
  const owner = await getOwner();
  if (!owner) return new Response(null, { status: 401 });
  const job = isUuid(id) ? await getJob(exec, id) : null;
  if (!job || job.userId !== owner.id) return new Response(null, { status: 404 });
  return Response.json({
    id: job.id, kind: job.kind, status: job.status, total: job.total, done: job.done,
    error: job.error, pauseReason: job.pauseReason, retryAfter: job.retryAfter,
  });
}

// { "action": "resume" | "cancel" }
export async function POST(request: Request, { params }: Ctx) {
  if (!sameHost(request.headers.get('origin'), request.headers.get('host'))) return new Response(null, { status: 403 });
  const { id } = await params;
  const owner = await getOwner();
  if (!owner) return new Response(null, { status: 401 });
  const action = ((await request.json().catch(() => null)) as { action?: unknown } | null)?.action;
  if (action !== 'resume' && action !== 'cancel') return new Response(null, { status: 400 });
  const job = isUuid(id) ? await getJob(exec, id) : null;
  if (!job || job.userId !== owner.id) return new Response(null, { status: 404 });
  if (action === 'resume' && !mayGenerate(owner.email)) return Response.json({ error: 'off' }, { status: 503 });
  const ok = action === 'resume' ? await resumeJob(exec, id) : await cancelJob(exec, id);
  return Response.json({ ok });
}
