import { randomBytes } from 'node:crypto';
import { getAllowedUser } from '@/lib/auth/server';
import { usedBytes } from '@/lib/notes-db';
import { MAX_FILE, checkUpload, ownsPath, pathPrefix } from '@/lib/notes-rules';
import { storage } from '@/lib/storage';
import { sameHost } from '@/lib/study';

// Development only: with no Blob token the browser cannot upload straight to a store, so it sends the file here
// and it is written through lib/storage.ts (the local folder). Production answers 404 whatever the token.
export async function POST(request: Request) {
  if (process.env.NODE_ENV === 'production') return new Response(null, { status: 404 });
  if (!sameHost(request.headers.get('origin'), request.headers.get('host'), request.headers.get('x-forwarded-host'))) return new Response(null, { status: 403 });
  const user = await getAllowedUser();
  if (!user) return new Response(null, { status: 401 });
  const name = new URL(request.url).searchParams.get('name') ?? '';
  const declared = Number(request.headers.get('content-length'));
  const check = checkUpload({ bytes: declared, type: request.headers.get('content-type') ?? '', used: await usedBytes() });
  if (!check.ok) return Response.json({ error: check.message }, { status: 400 });
  const body = Buffer.from(await request.arrayBuffer());
  if (body.length > MAX_FILE || body.length !== declared) return new Response(null, { status: 400 });
  const pathname = `${pathPrefix(user.id)}${name.replace(/\.pdf$/i, '')}-${randomBytes(4).toString('hex')}.pdf`;
  if (!ownsPath(pathname, user.id)) return new Response(null, { status: 400 });
  await storage().put(pathname, body);
  return Response.json({ pathname });
}
