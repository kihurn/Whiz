import { createHash } from 'node:crypto';

// SHA-256 of a stream, and whether it starts like a PDF. The server computes this, never the browser.
export async function sha256(stream: ReadableStream<Uint8Array>): Promise<{ hex: string; isPdf: boolean }> {
  const hash = createHash('sha256');
  let head = Buffer.alloc(0);
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (head.length < 5) head = Buffer.concat([head, value]).subarray(0, 5);
    hash.update(value);
  }
  return { hex: hash.digest('hex'), isPdf: head.toString('latin1') === '%PDF-' };
}
