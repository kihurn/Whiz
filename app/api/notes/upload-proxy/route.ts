import { randomBytes } from 'node:crypto';
import { getAllowedUser } from '@/lib/auth/server';
import { usedBytes } from '@/lib/notes-db';
import { MAX_FILE, NOT_PDF, checkUpload, ownsPath, pathPrefix } from '@/lib/notes-rules';
import { storage } from '@/lib/storage';
import { sameHost } from '@/lib/study';

// Server-side fallback PDF upload route when direct browser-to-Blob PUT fails inside preview sandboxes.
export async function POST(request: Request) {
  if (!sameHost(request.headers.get('origin'), request.headers.get('host'), request.headers.get('x-forwarded-host'))) {
    return new Response(null, { status: 403 });
  }
  const user = await getAllowedUser();
  if (!user) return new Response(null, { status: 401 });
  const name = new URL(request.url).searchParams.get('name') ?? 'lecture.pdf';
  const declared = Number(request.headers.get('content-length'));
  const contentType = request.headers.get('content-type') ?? '';
  if (!Number.isFinite(declared) || declared <= 0) {
    return Response.json({ error: 'Empty upload.' }, { status: 400 });
  }
  const check = checkUpload({ bytes: declared, type: contentType, used: await usedBytes() });
  if (!check.ok) return Response.json({ error: check.message }, { status: 400 });
  const body = Buffer.from(await request.arrayBuffer());
  if (body.length === 0 || body.length > MAX_FILE || body.length !== declared) {
    return new Response(null, { status: 400 });
  }
  if (!body.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    return Response.json({ error: NOT_PDF }, { status: 400 });
  }
  const base = name.replace(/\.pdf\s*$/i, '').replace(/[^\p{L}\p{N}._ -]/gu, '_').replace(/\.{2,}/g, '.').replace(/^\.+|\.+$/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'lecture';
  const pathname = `${pathPrefix(user.id)}${base}-${randomBytes(4).toString('hex')}.pdf`;
  if (!ownsPath(pathname, user.id)) return new Response(null, { status: 400 });
  await storage().put(pathname, body);
  return Response.json({ pathname });
}
