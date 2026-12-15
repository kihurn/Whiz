import { getAllowedUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { loadDocument } from '@/lib/notes-db';
import { parseRange } from '@/lib/range';
import { storage } from '@/lib/storage';

// Streams a lecture PDF to its owner, with byte ranges so pdf.js fetches only the pages it needs.
// The storage URL never leaves the server.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAllowedUser();
  if (!user) return new Response(null, { status: 401 });
  const { id } = await params;
  const doc = isUuid(id) ? await loadDocument(user.id, id) : null;
  if (!doc) return new Response(null, { status: 404 }); // someone else's lecture looks the same as none

  const etag = `"${doc.hash}"`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'inline',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=86400',
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
  };
  if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });

  const range = parseRange(request.headers.get('range'), doc.bytes);
  if (range === 'unsatisfiable') return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${doc.bytes}` } });

  const body = await storage().stream(doc.blobPath, range ?? undefined);
  if (!body) return new Response(null, { status: 404 });
  if (!range) return new Response(body, { status: 200, headers: { ...headers, 'Content-Length': String(doc.bytes) } });
  return new Response(body, {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${doc.bytes}`, 'Content-Length': String(range.end - range.start + 1) },
  });
}
