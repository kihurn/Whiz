import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import type { ByteRange } from './range.ts';

// Where lecture PDFs live. Paths look like notes/<user id>/<name>.pdf.
export interface Storage {
  put(path: string, body: Buffer): Promise<void>;
  head(path: string): Promise<{ size: number } | null>;
  // null when the file does not exist. With a range, only those bytes (inclusive).
  stream(path: string, range?: ByteRange): Promise<ReadableStream<Uint8Array> | null>;
  delete(path: string): Promise<void>; // deleting a missing file is not an error
}

// Development only (Storage in lib/storage.ts picks it when there is no Blob token).
export function localStorage(root: string): Storage {
  const base = resolve(root);
  const file = (path: string) => {
    const full = resolve(base, path);
    if (!full.startsWith(base + sep)) throw new Error('path outside storage');
    return full;
  };
  return {
    async put(path, body) {
      const full = file(path);
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, body);
    },
    async head(path) {
      const s = await stat(file(path)).catch(() => null);
      return s?.isFile() ? { size: s.size } : null;
    },
    async stream(path, range) {
      const full = file(path);
      if (!(await stat(full).catch(() => null))?.isFile()) return null;
      return Readable.toWeb(createReadStream(full, range)) as ReadableStream<Uint8Array>;
    },
    async delete(path) {
      await rm(file(path), { force: true });
    },
  };
}
