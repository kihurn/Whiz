'use client';

import { useEffect, useRef, useState } from 'react';
import type { Box } from '@/lib/figures';

type Pdf = import('pdfjs-dist').PDFDocumentProxy;

// One PDF per lecture is opened once and shared by every page picture. pdf.js asks the route for byte ranges,
// so a phone fetches only the pages it shows. Nothing is stored: a picture is drawn when it is near the screen.
const opened = new Map<string, Promise<Pdf>>();
let queue: Promise<unknown> = Promise.resolve();
const inLine = <T,>(job: () => Promise<T>) => { const run = queue.then(job, job); queue = run.catch(() => undefined); return run; };

function openPdf(id: string): Promise<Pdf> {
  let pdf = opened.get(id);
  if (!pdf) {
    pdf = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
      return pdfjs.getDocument({ url: `/api/notes/pdf/${id}` }).promise as Promise<Pdf>;
    })();
    opened.set(id, pdf);
    pdf.catch(() => opened.delete(id)); // a failed open is tried again next time
  }
  return pdf;
}

const WHOLE = { x: 0, y: 0, w: 1, h: 1 };

// The page, or a `crop` of it, drawn on a canvas that fills its box. `maxPx` caps the pixel width (small for thumbnails, large for zoom).
export function PageImage({ documentId, pageNo, label, maxPx = 900, eager = false, crop = WHOLE }: { documentId: string; pageNo: number; label: string; maxPx?: number; eager?: boolean; crop?: Box }) {
  const { x, y, w, h } = crop;
  const box = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(eager);
  const [ratio, setRatio] = useState(4 / 3);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (eager || !box.current) return;
    const watch = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '500px 0px' });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [eager]);

  useEffect(() => {
    const c = canvas.current;
    if (!near || !c || !box.current) return;
    let live = true;
    let task: { cancel: () => void } | undefined;
    const width = box.current.clientWidth || 300;
    inLine(async () => {
      if (!live) return;
      try {
        const page = await (await openPdf(documentId)).getPage(pageNo);
        if (!live) return page.cleanup();
        const base = page.getViewport({ scale: 1 });
        const px = Math.min(maxPx, Math.round(width * Math.min(window.devicePixelRatio || 1, 2)));
        const scale = px / (base.width * w);
        // The page is shifted so the crop's corner lands on the canvas corner.
        const viewport = page.getViewport({ scale, offsetX: -x * base.width * scale, offsetY: -y * base.height * scale });
        setRatio((base.width * w) / (base.height * h));
        c.width = Math.floor(base.width * w * scale);
        c.height = Math.floor(base.height * h * scale);
        const render = page.render({ canvas: c, viewport });
        task = render;
        await render.promise;
        page.cleanup();
        setFailed(false);
      } catch (error) {
        if ((error as Error)?.name !== 'RenderingCancelledException' && live) setFailed(true);
      }
    });
    return () => {
      live = false;
      task?.cancel();
      c.width = c.height = 0; // hand the pixels back when the picture leaves the screen
    };
  }, [near, documentId, pageNo, maxPx, x, y, w, h]);

  return (
    <span ref={box} className="pgimg" style={{ aspectRatio: String(ratio) }} role="img" aria-label={label}>
      <canvas ref={canvas} aria-hidden="true" />
      {failed && <span className="none">The page picture did not load. The text is fine.</span>}
    </span>
  );
}
