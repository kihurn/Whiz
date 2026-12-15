// HTTP byte ranges for the PDF route. Pure: runs under node --test.

export type ByteRange = { start: number; end: number }; // both inclusive

// null: no usable Range header, send the whole file. 'unsatisfiable': answer 416.
export function parseRange(header: string | null, size: number): ByteRange | 'unsatisfiable' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? ''); // several ranges are not parsed: whole file
  if (!m || (m[1] === '' && m[2] === '')) return null;
  if (size <= 0) return 'unsatisfiable';
  let start: number;
  let end: number;
  if (m[1] === '') {
    const n = Number(m[2]); // the last n bytes
    if (n === 0) return 'unsatisfiable';
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start >= size || start > end ? 'unsatisfiable' : { start, end };
}

// For a store that ignores Range: keep bytes start..end of a stream.
export function sliceStream(source: ReadableStream<Uint8Array>, { start, end }: ByteRange): ReadableStream<Uint8Array> {
  let pos = 0;
  return source.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      const from = Math.max(start - pos, 0);
      const to = Math.min(end + 1 - pos, chunk.length);
      if (to > from) controller.enqueue(chunk.subarray(from, to));
      pos += chunk.length;
      if (pos > end) controller.terminate();
    },
  }));
}
