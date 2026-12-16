import { getAllowedUser } from '@/lib/auth/server';
import { mayGenerate } from '@/lib/core-client';
import { ensureJobs, exec } from '@/lib/jobs-server';
import { unreadDocuments } from '@/lib/notes-db';

// What is waiting for this user: lectures still to read in the browser and, for the owner, the jobs to drive.
// Looking also creates the jobs a read lecture is waiting for, so nothing needs a button.
export async function GET() {
  const user = await getAllowedUser();
  if (!user) return new Response(null, { status: 401 });
  const write = mayGenerate(user.email);
  if (write) await ensureJobs(user.id);
  const jobs = write
    ? (await exec('select id, status, done, retry_after from generation_jobs where user_id = $1 order by created_at', [user.id]))
      .map(r => ({ id: r.id as string, status: r.status as string, done: r.done as number, retryAfter: r.retry_after ? new Date(r.retry_after as string).toISOString() : null }))
    : [];
  return Response.json({ jobs, unread: (await unreadDocuments(user.id)).map(({ id, title }) => ({ id, title })) });
}
