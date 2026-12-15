import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { localStorage } from '../lib/storage-local.ts';
import { sha256 } from '../lib/hash.ts';

async function text(stream: ReadableStream<Uint8Array> | null) {
  assert.ok(stream);
  return Buffer.from(await new Response(stream).arrayBuffer()).toString();
}

test('local storage: put, head, stream, range, delete', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'whiz-blob-'));
  try {
    const s = localStorage(dir);
    assert.equal(await s.head('notes/u1/a.pdf'), null);
    await s.put('notes/u1/a.pdf', Buffer.from('0123456789'));
    assert.deepEqual(await s.head('notes/u1/a.pdf'), { size: 10 });
    assert.equal(await text(await s.stream('notes/u1/a.pdf')), '0123456789');
    assert.equal(await text(await s.stream('notes/u1/a.pdf', { start: 2, end: 4 })), '234');
    assert.equal(await s.stream('notes/u1/missing.pdf'), null);
    await s.delete('notes/u1/a.pdf');
    assert.equal(await s.head('notes/u1/a.pdf'), null);
    await s.delete('notes/u1/a.pdf'); // deleting twice is fine
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('local storage refuses a path that leaves its folder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'whiz-blob-'));
  try {
    const s = localStorage(dir);
    await assert.rejects(s.put('../escape.pdf', Buffer.from('x')));
    await assert.rejects(s.stream('notes/../../escape.pdf'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sha256 hashes a stream and reports whether it is a PDF', async () => {
  const body = Buffer.from('%PDF-1.7 hello');
  const stream = new Response(body).body!;
  const r = await sha256(stream);
  assert.equal(r.hex, createHash('sha256').update(body).digest('hex'));
  assert.equal(r.isPdf, true);
  assert.equal((await sha256(new Response(Buffer.from('nope')).body!)).isPdf, false);
  assert.equal(r.hex, (await sha256(new Response(body).body!)).hex);
});

test('sliceStream keeps only the asked bytes, across chunk borders', async () => {
  const { sliceStream } = await import('../lib/range.ts');
  const parts = ['0123', '4567', '89'];
  const source = new ReadableStream<Uint8Array>({
    start(c) { for (const p of parts) c.enqueue(Buffer.from(p)); c.close(); },
  });
  assert.equal(await text(sliceStream(source, { start: 2, end: 8 })), '2345678');
});
