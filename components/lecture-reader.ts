import { saveFoundFigures, saveNotePages, saveScanPages } from '@/app/(app)/notes/actions';
import { imageBoxes, pickFigures, type Found } from '@/lib/figures';
import { checkPage, repeatedLines, stripRepeated } from '@/lib/note-quality';
import { isFlagged, itemsToText, ocrPlan, pickBest, type PageResult } from '@/lib/notes-read';

// closer: a second pass over flagged pages; step of steps says how far along that pass is.
export type ReadProgress = { page: number; total: number; closer: boolean; step: number; steps: number };

async function pdfLib() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
  return pdfjs;
}

const BATCH = 10;

// What the browser sends for a page: the server works out kind and links from the text and these urls.
type Sent = PageResult & { pageNo: number; urls: string[] };

// The urls of the page's link annotations (the server keeps only http and https). A page that cannot give them gives none.
async function annotationUrls(page: { getAnnotations: () => Promise<unknown[]> }): Promise<string[]> {
  try {
    return ((await page.getAnnotations()) as { subtype?: string; url?: string; unsafeUrl?: string }[])
      .filter(a => a.subtype === 'Link').flatMap(a => { const u = a.url ?? a.unsafeUrl; return typeof u === 'string' ? [u] : []; });
  } catch { return []; }
}
const OCR_SIDE = 1600; // longest side in pixels of the image given to OCR: sharp enough, light on a phone

// Reads one uploaded lecture in this browser: pdf.js text layer for every page, OCR for the pages that fail
// the check (one at a time), page text saved to the server as it goes. Only text leaves the device.
// Resolves with the number of flagged pages left after reading.
export async function readLecture(documentId: string, onProgress: (p: ReadProgress) => void, signal?: AbortSignal): Promise<{ total: number; flagged: number }> {
  const pdfjs = await pdfLib();
  const task = pdfjs.getDocument({ url: `/api/notes/pdf/${documentId}` });
  const pdf = await task.promise;
  const total = pdf.numPages;
  const stop = () => { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); };
  const save = async (rows: Sent[]) => {
    const r = await saveNotePages(documentId, rows);
    if (!r.ok) throw new Error(r.message);
  };
  try {
    const raw: string[] = [];
    const urls: string[][] = [];
    for (let n = 1; n <= total; n++) {
      stop();
      onProgress({ page: n, total, closer: false, step: n - 1, steps: total });
      const page = await pdf.getPage(n);
      raw.push(itemsToText((await page.getTextContent()).items as { str?: string; hasEOL?: boolean }[]));
      urls.push(await annotationUrls(page));
      page.cleanup();
    }
    // The running header and footer are not the page's own text: they are cut out before anything is saved.
    const boilerplate = repeatedLines(raw);
    const texts = raw.map(t => stripRepeated(t, boilerplate));
    const checks = texts.map(t => checkPage(t));
    const results: PageResult[] = texts.map((text, i) => ({ text, source: 'layer', quality: checks[i].quality }));
    for (let i = 0; i < total; i += BATCH) {
      stop();
      await save(results.slice(i, i + BATCH).map((r, j) => ({ pageNo: i + j + 1, urls: urls[i + j], ...r })));
    }

    const plan = ocrPlan(checks);
    if (plan.length) {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      try {
        for (const [k, n] of plan.entries()) {
          stop();
          onProgress({ page: n, total, closer: true, step: k, steps: plan.length });
          const page = await pdf.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(2, OCR_SIDE / Math.max(base.width, base.height)) });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          await page.render({ canvas, viewport }).promise;
          const { data } = await worker.recognize(canvas);
          canvas.width = canvas.height = 0; // hand the pixels back at once
          page.cleanup();
          const best = pickBest(results[n - 1], stripRepeated(itemsToText(data.text.split('\n').map(str => ({ str, hasEOL: true }))), boilerplate), data.confidence);
          if (best !== results[n - 1]) {
            results[n - 1] = best;
            await save([{ pageNo: n, urls: urls[n - 1], ...best }]);
          }
        }
      } finally {
        await worker.terminate();
      }
    }
    return { total, flagged: results.filter(r => isFlagged(r.quality)).length };
  } finally {
    await task.destroy();
  }
}

// How many pages a file has, read from the file itself in this browser. Throws when pdf.js cannot open it.
export async function countPages(file: File): Promise<number> {
  const pdfjs = await pdfLib();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const n = (await task.promise).numPages;
  await task.destroy();
  return n;
}

// Re-scan an already read lecture: kind and links only. The PDF is read again but no text is saved and no edit is touched.
export async function rescanLecture(documentId: string, onProgress: (page: number, total: number) => void): Promise<number> {
  const pdfjs = await pdfLib();
  const task = pdfjs.getDocument({ url: `/api/notes/pdf/${documentId}` });
  try {
    const pdf = await task.promise;
    const raw: string[] = [];
    const urls: string[][] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      onProgress(n, pdf.numPages);
      const page = await pdf.getPage(n);
      raw.push(itemsToText((await page.getTextContent()).items as { str?: string; hasEOL?: boolean }[]));
      urls.push(await annotationUrls(page));
      page.cleanup();
    }
    const boilerplate = repeatedLines(raw);
    let saved = 0;
    for (let i = 0; i < raw.length; i += BATCH) {
      const rows = raw.slice(i, i + BATCH).map((t, j) => ({ pageNo: i + j + 1, text: stripRepeated(t, boilerplate), urls: urls[i + j] }));
      const r = await saveScanPages(documentId, rows);
      if (!r.ok) throw new Error(r.message);
      saved += r.saved;
    }
    return saved;
  } finally {
    await task.destroy();
  }
}

// Looks for the pictures on every page of an already uploaded lecture. Only their places are saved.
// shortcut: drawings made of lines and shapes are not images and are not found; the owner marks those by hand.
export async function findFigures(documentId: string, onProgress: (page: number, total: number) => void): Promise<number> {
  const pdfjs = await pdfLib();
  const task = pdfjs.getDocument({ url: `/api/notes/pdf/${documentId}` });
  try {
    const pdf = await task.promise;
    const pages: { pageNo: number; boxes: Found[] }[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      onProgress(n, pdf.numPages);
      const page = await pdf.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const { fnArray, argsArray } = await page.getOperatorList();
      pages.push({ pageNo: n, boxes: imageBoxes(fnArray, argsArray, pdfjs.OPS, view.transform, view.width, view.height) });
      page.cleanup();
    }
    const r = await saveFoundFigures(documentId, pickFigures(pages));
    if (!r.ok) throw new Error(r.message);
    return r.added;
  } finally {
    await task.destroy();
  }
}
