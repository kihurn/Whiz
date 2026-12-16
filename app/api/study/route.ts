import { requireUser } from '@/lib/auth/server';
import { isUuid, saveStudyTime } from '@/lib/db';
import { sameHost } from '@/lib/study';

// Called by useStudyTime. A route, not a server action: keepalive lets the send outlive the page.
export async function POST(request: Request) {
  if (!sameHost(request.headers.get('origin'), request.headers.get('host'), request.headers.get('x-forwarded-host'))) return new Response(null, { status: 403 });
  const user = await requireUser();
  const { id, ms } = (await request.json().catch(() => null)) ?? {};
  if (!isUuid(id) || !Number.isFinite(ms)) return new Response(null, { status: 400 });
  // Sending the same id again is safe: the larger total wins.
  await saveStudyTime(user.id, id, Math.min(14_400_000, Math.max(0, Math.round(ms))));
  return new Response(null, { status: 204 });
}
