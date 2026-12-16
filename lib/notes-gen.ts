// Notes written by the local model from a lecture's page text. They are live at once. Pure of Next.js: runs under node --test.
import { chat, CoreError, type ChatRequest, type Schema } from './core-client.ts';
import type { Exec, Handler } from './jobs.ts';
import { generatorText } from './notes-view.ts';

export const MAX_PAGES = 4;
export const MAX_CHARS = 3000; // page text per request
const MAX_TOKENS = 4500; // answer size; well inside C0RE 8,192 output limit
// A batch holds a 300 s lease and one call may take 240 s: retry fast catches within 45 s.
export const RETRY_WINDOW_MS = 45_000;

export type Page = { pageNo: number; text: string; source: string; kind: string; quality: number };

// Slide titles are often stored twice ("MigrationMigration"): keep one, on its own line. Addresses are dropped.
export function cleanText(text: string): string {
  return text.replace(/https?:\/\/\S+/g, '').trim().replace(/^([\s\S]{4,}?)\n?\1/, '$1\n').replace(/\n{2,}/g, '\n').trim();
}

// The text a page gives the model, or null: nothing reviewed to read, unreadable OCR, or a slide with no content.
export function noteText(page: Page): string | null {
  const text = generatorText({ ...page, text: cleanText(page.text) });
  if (text === null) return null;
  if (page.source === 'ocr' && page.quality < 0.5) return null;
  if (page.pageNo === 1 && page.kind === 'little-text') return null; // the title slide
  const first = text.split('\n')[0].trim();
  if (/^(agenda|outline|(table of )?contents|references?|bibliography)\s*:?$/i.test(first)) return null;
  const line = text.replace(/\s+/g, ' ');
  if (line.length < 60 && /^(thank you|thanks\b|any questions|questions\s*\?|q ?& ?a\b)/i.test(line)) return null;
  return text.slice(0, MAX_CHARS);
}

// Page numbers in small runs, bounded by page count and characters.
export function groupPages(pages: Page[]): number[][] {
  const groups: number[][] = [];
  let size = 0;
  for (const page of [...pages].sort((a, b) => a.pageNo - b.pageNo)) {
    const text = noteText(page);
    if (text === null) continue;
    const last = groups.at(-1);
    if (last && last.length < MAX_PAGES && size + text.length <= MAX_CHARS) {
      last.push(page.pageNo);
      size += text.length;
    } else {
      groups.push([page.pageNo]);
      size = text.length;
    }
  }
  return groups;
}

const SYSTEM = `You write well-structured study notes from the text of lecture slides.
Rules:
- Use only what the slides say. Add no facts, examples, names or numbers of your own, even ones you know are true.
- Consolidate closely related slides in this batch into coherent sections with clear headings rather than making tiny separate sections per slide.
- Keep the slides' meaning and terminology. Keep every number, measurement, stage sequence, definition and named term that matters.
- Rewrite concisely and clearly. Do not copy slide titles twice, and repeat nothing between sections.
- Leave out agenda, thank-you, question, reference and joke slides, and running headers. If nothing is left, return no sections.
- A video on a slide may only be mentioned as existing. You have not seen it, so never describe or summarise it.
- Text read from a picture may be garbled. Leave out anything you cannot read with certainty.
- Each section has a clear heading, optional short paragraphs, clean bullets, and key terms only when the slides genuinely define or explain them (never repeat the term itself as its definition).
- Add a comparison table whenever slides compare two or more structures, stages, regions, types, or mechanisms, or clearly present tabular data.
- sourcePages lists the page numbers the section was written from.`;

export function notesRequest(pages: { pageNo: number; text: string; video: boolean }[], problems: string[] = []): ChatRequest {
  const str: Schema = { type: 'string' };
  const list = (items: Schema, maxItems: number): Schema => ({ type: 'array', items, maxItems });
  const object = (properties: Record<string, Schema>): Schema => ({ type: 'object', properties, required: Object.keys(properties) });
  const section = object({
    heading: { type: 'string', minLength: 1 },
    paragraphs: list(str, 6),
    bullets: list(str, 12),
    keyTerms: list(object({ term: str, definition: str }), 8),
    tables: list(object({ headers: list(str, 6), rows: list(list(str, 6), 20) }), 3),
    sourcePages: { type: 'array', items: { type: 'integer' }, minItems: 1, maxItems: MAX_PAGES },
  });
  const user = pages.map(p => `Page ${p.pageNo}:${p.video ? '\n(This slide links to a video.)' : ''}\n${p.text}`).join('\n\n');
  const again = problems.length ? `\n\nA first try was rejected. Use only words and numbers from these pages. ${problems.join(' ')}` : '';
  return {
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user + again }],
    schema: object({ sections: list(section, 6) }),
    temperature: 0.1,
    maxTokens: MAX_TOKENS,
  };
}

export type Body = {
  paragraphs: string[]; bullets: string[];
  keyTerms: { term: string; definition: string }[];
  tables: { headers: string[]; rows: string[][] }[];
};
export type Section = Body & { heading: string; sourcePages: number[]; checkFlag: boolean; checkReason: string | null };

const NUMBER = /\d+(?:\.\d+)?/g;
const numbers = (s: string) => s.replace(/(\d),(?=\d{3}\b)/g, '$1').match(NUMBER) ?? [];
const acronym = (w: string) => /\p{Lu}.*\p{Lu}|^\p{Ll}+\p{Lu}/u.test(w);

// Numbers and named terms that the source pages do not have. A screen for invented content, not a proof.
// shortcut: a name that opens a sentence and new claims in ordinary words pass; a section that is caught is shown with a tag.
export function unsupported(section: Body & { heading: string }, source: string): string[] {
  const text = source.toLowerCase().replace(/’/g, "'");
  const known = new Set(numbers(source));
  const has = (word: string) => {
    const w = word.toLowerCase().replace(/’/g, "'").replace(/'s$/, '');
    return text.includes(w) || (w.length > 4 && text.includes(w.replace(/(es|s)$/, '')));
  };
  const missing = new Set<string>();
  // mode: 'prose' checks capitalised words inside a sentence, 'term' every longer word, 'heading' acronyms only.
  const check = (s: string, mode: 'prose' | 'term' | 'heading') => {
    for (const n of numbers(s)) if (!known.has(n)) missing.add(n);
    for (const sentence of s.split(/(?<=[.!?:;])\s+|->|\n/)) {
      [...sentence.matchAll(/\p{L}[\p{L}\p{N}'’-]*/gu)].forEach(([word], i) => {
        const named = acronym(word) || (mode === 'term' ? word.length > 3 : mode === 'prose' && i > 0 && /^\p{Lu}./u.test(word));
        if (named && !has(word)) missing.add(word);
      });
    }
  };
  check(section.heading, 'heading');
  for (const s of [...section.paragraphs, ...section.bullets]) check(s, 'prose');
  for (const k of section.keyTerms) { check(k.term, 'term'); check(k.definition, 'prose'); }
  for (const t of section.tables) for (const s of [...t.headers, ...t.rows.flat()]) check(s, 'prose');
  return [...missing];
}

// Turns a schema-checked answer into sections: empty parts dropped, page numbers held to the group, suspects flagged.
export function checkSections(answer: { sections: (Body & { heading: string; sourcePages: number[] })[] }, pages: { pageNo: number; text: string }[]): Section[] {
  const texts = new Map(pages.map(p => [p.pageNo, p.text]));
  const out: Section[] = [];
  const lines = (list: string[]) => list.map(s => s.trim()).filter(Boolean);
  const normTerm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  for (const s of answer.sections) {
    const body = {
      heading: s.heading.trim(),
      paragraphs: lines(s.paragraphs), bullets: lines(s.bullets),
      keyTerms: s.keyTerms.map(k => ({ term: k.term.trim(), definition: k.definition.trim() })).filter(k => k.term && k.definition && normTerm(k.term) !== normTerm(k.definition)),
      tables: s.tables.filter(t => t.rows.some(r => r.some(c => c.trim()))),
    };
    if (!body.heading || body.paragraphs.length + body.bullets.length + body.keyTerms.length + body.tables.length === 0) continue;
    const inside = [...new Set(s.sourcePages.filter(n => texts.has(n)))].sort((a, b) => a - b);
    const sourcePages = inside.length ? inside : [...texts.keys()];
    const reasons: string[] = [];
    if (!inside.length || s.sourcePages.some(n => !texts.has(n))) reasons.push('Page reference was wrong.');
    const missing = unsupported(body, sourcePages.map(n => texts.get(n)).join('\n'));
    if (missing.length) reasons.push(`Not found on the source pages: ${missing.slice(0, 8).join(', ')}`);
    out.push({ ...body, sourcePages, checkFlag: reasons.length > 0, checkReason: reasons.join(' ') || null });
  }
  return out;
}

const loadPages = async (sql: Exec, documentId: string): Promise<(Page & { video: boolean })[]> =>
  (await sql(
    `select n.page_no, n.text, n.source, n.kind, n.quality from note_pages n
     where n.document_id = $1 order by n.page_no`,
    [documentId],
  )).map(r => ({ pageNo: r.page_no as number, text: r.text as string, source: r.source as string, kind: r.kind as string, quality: Number(r.quality), video: r.kind === 'video' }));

// The batches of a new job, fixed at its start so a later text edit never shifts them.
export const planNotes = async (sql: Exec, documentId: string) => groupPages(await loadPages(sql, documentId));

// The 'notes' job handler. Its result is saved with the batch, and the sections with it (saveBatch).
export function notesHandler(sql: Exec, send: typeof chat = chat): Handler {
  return async (job, batchNumber) => {
    const wanted = (job.params.groups as number[][])[batchNumber - 1];
    const pages = (await loadPages(sql, job.documentId!))
      .filter(p => wanted.includes(p.pageNo))
      .flatMap(p => { const text = noteText(p); return text === null ? [] : [{ pageNo: p.pageNo, text, video: p.video }]; });
    if (pages.length === 0) return { sections: [] };
    const flagged = (list: Section[]) => list.filter(s => s.checkFlag).length;
    const started = Date.now();
    let sections = checkSections(await send(notesRequest(pages)), pages);
    // One more try when the check caught something; what is still caught is shown with a tag.
    if (flagged(sections) && Date.now() - started < RETRY_WINDOW_MS) {
      try {
        const again = checkSections(await send(notesRequest(pages, sections.flatMap(s => s.checkReason ?? []))), pages);
        if (again.length >= sections.length && flagged(again) < flagged(sections)) sections = again;
      } catch (e) {
        if (!(e instanceof CoreError && e.code === 'bad_output')) throw e; // keep the first answer
      }
    }
    return { sections };
  };
}

export type NotesJob = { id: string; documentId: string; status: string; total: number; done: number; pauseReason: string | null; retryAfter: string | null };

// The newest job of one kind for each lecture in the shared library.
export async function latestJobs(sql: Exec, kind: 'notes' | 'questions' = 'notes'): Promise<NotesJob[]> {
  const rows = await sql(
    `select distinct on (document_id) id, document_id, status, total, done, pause_reason, retry_after from generation_jobs
     where kind = $1 and document_id is not null order by document_id, created_at desc`,
    [kind],
  );
  return rows.map(r => ({
    id: r.id as string, documentId: r.document_id as string, status: r.status as string, total: r.total as number, done: r.done as number,
    pauseReason: (r.pause_reason as string | null) ?? null, retryAfter: r.retry_after ? new Date(r.retry_after as string).toISOString() : null,
  }));
}
