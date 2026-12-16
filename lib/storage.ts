import 'server-only';
import { BlobNotFoundError, del, get, head, put } from '@vercel/blob';
import { sliceStream } from './range.ts';
import { localStorage, type Storage } from './storage-local.ts';

export type { Storage };

// Private Blob store. The token is read per call so a build without it still loads this module.
function blobStorage(): Storage {
  const token = () => (process.env.BLOB_READ_WRITE_TOKEN ?? '').trim().replace(/^["']|["']$/g, '');
  return {
    async put(path, body) {
      await put(path, body, { access: 'private', contentType: 'application/pdf', addRandomSuffix: false, allowOverwrite: false, token: token() });
    },
    async head(path) {
      try {
        return { size: (await head(path, { token: token() })).size };
      } catch (error) {
        if (error instanceof BlobNotFoundError) return null;
        throw error;
      }
    },
    async stream(path, range) {
      const result = await get(path, {
        access: 'private',
        token: token(),
        ...(range && { headers: { Range: `bytes=${range.start}-${range.end}` } }),
      });
      if (!result || result.statusCode !== 200) return null;
      // A store that ignored Range sends the whole file: cut it here rather than send the wrong bytes.
      return range && !result.headers.get('content-range') ? sliceStream(result.stream, range) : result.stream;
    },
    async delete(path) {
      await del(path, { token: token() }); // deleting a missing blob does not throw
    },
  };
}

let local: Storage | undefined;

// Blob when its token is set. The local folder only in development: production never writes to disk.
export function storage(): Storage {
  if (process.env.BLOB_READ_WRITE_TOKEN) return blobStorage();
  if (process.env.NODE_ENV === 'production') throw new Error('BLOB_READ_WRITE_TOKEN is not set');
  return (local ??= localStorage('.blob-dev'));
}
