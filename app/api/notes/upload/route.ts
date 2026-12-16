import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { getAllowedUser } from '@/lib/auth/server';
import { usedBytes } from '@/lib/notes-db';
import { CAP, MAX_FILE, checkUpload, ownsPath } from '@/lib/notes-rules';
import { sameHost } from '@/lib/study';

// The browser asks here for a short token, then uploads straight to the private store.
// clientPayload is the JSON {"bytes": number} the browser says it will send; the token itself enforces the limit.
export async function POST(request: Request) {
  if (!sameHost(request.headers.get('origin'), request.headers.get('host'), request.headers.get('x-forwarded-host'))) return new Response(null, { status: 403 });
  const user = await getAllowedUser();
  if (!user) return new Response(null, { status: 401 });
  const body = (await request.json().catch(() => null)) as HandleUploadBody | null;
  // Only token requests: the upload-completed webhook is not used, so nothing unsigned gets in.
  if (body?.type !== 'blob.generate-client-token') return new Response(null, { status: 400 });
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!ownsPath(pathname, user.id)) throw new Error('That file name is not allowed.');
        const bytes = Number((JSON.parse(clientPayload || '{}') as { bytes?: unknown } | null)?.bytes);
        const used = await usedBytes();
        const check = checkUpload({ bytes, type: 'application/pdf', used });
        if (!check.ok) throw new Error(check.message);
        return {
          allowedContentTypes: ['application/pdf'],
          maximumSizeInBytes: Math.min(MAX_FILE, CAP - used),
          addRandomSuffix: true,
          allowOverwrite: false,
          validUntil: Date.now() + 10 * 60 * 1000,
        };
      },
    });
    return Response.json(json);
  } catch (error) {
    // The message is one of ours (fixed copy) or a library error; neither holds a secret.
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
