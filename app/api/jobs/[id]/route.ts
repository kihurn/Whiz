import { getOwner } from '@/lib/auth/server';
import { mayGenerate } from '@/lib/core-client';
import { isUuid } from '@/lib/db';
import { cancelJob, getJob, resumeJob, retryJob } from '@/lib/jobs';
import { exec } from '@/lib/jobs-server';
import { sameHost } from '@/lib/study';

type Ctx = { params: Promise<{ id: string }> };

// { "action": "resume" | "cancel" }. Resume also restarts a failed job. Another owner's job is a 404.
export async function POST(request: Request, { params }: Ctx) {
  if (!sameHost(request.headers.get('origin'), request.headers.get('host'), request.headers.get('x-forwarded-host'))) return new Response(null, { status: 403 });
  const { id } = await params;
  const owner = await getOwner();
  if (!owner) return new Response(null, { status: 401 });
  const action = ((await request.json().catch(() => null)) as { action?: unknown } | null)?.action;
  if (action !== 'resume' && action !== 'cancel') return new Response(null, { status: 400 });
  const job = isUuid(id) ? await getJob(exec, id) : null;
  if (!job) return new Response(null, { status: 404 });
  if (action === 'resume' && !mayGenerate(owner.email)) return Response.json({ error: 'off' }, { status: 503 });
  const ok = action === 'resume' ? (await resumeJob(exec, id)) || (await retryJob(exec, id)) : await cancelJob(exec, id);
  return Response.json({ ok });
}
