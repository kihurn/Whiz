// Reading a lecture in the browser: text from a pdf.js page, which pages need OCR, what the server accepts.
// Pure: runs under node --test.
import { checkPage, pageKind, type PageCheck, type PageKind } from './note-quality.ts';
import { pageLinks, type PageLink } from './page-links.ts';

export const FLAG_BELOW = 0.5; // note-quality gives flagged pages 0.45 or less and clean ones 0.6 or more
export const OCR_MAX = 20; // pages OCR'd per lecture in one run: a phone should not grind for minutes
export const MAX_TEXT = 20000;
export const OCR_MIN_CONFIDENCE = 60;

export const isFlagged = (quality: number) => quality < FLAG_BELOW;

// pdf.js text items to lines. Each item has `str` and `hasEOL`; marked-content items have no `str`.
export function itemsToText(items: { str?: string; hasEOL?: boolean }[]): string {
  let out = '';
  for (const it of items) if (typeof it.str === 'string') out += it.str + (it.hasEOL ? '\n' : '');
  return out.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

// The flagged pages to OCR, in page order, never more than the cap.
export function ocrPlan(checks: PageCheck[], max = OCR_MAX): number[] {
  const pages: number[] = [];
  checks.forEach((c, i) => { if (c.flagged && pages.length < max) pages.push(i + 1); });
  return pages;
}

export type PageResult = { text: string; source: 'layer' | 'ocr'; quality: number };

// OCR text replaces the text layer only when it reads better and is itself fine to keep, or when the layer has no words
// at all. Noisy OCR of a diagram never overwrites a clean title. Its quality is capped by the engine's confidence.
export function pickBest(layer: PageResult, ocrText: string, confidence: number, boilerplate: string[] = []): PageResult {
  const check = checkPage(ocrText, { boilerplate });
  const quality = Math.round(Math.min(check.quality, Math.max(0, Math.min(1, confidence / 100))) * 100) / 100;
  const better = quality > layer.quality && (!isFlagged(quality) || layer.text.trim() === '');
  return better ? { text: ocrText, source: 'ocr', quality } : layer;
}

export const readingLabel = (page: number, total: number, closer = false) =>
  closer ? `Taking a closer look at page ${page} of ${total}` : `Reading page ${page} of ${total}`;

export const summary = (total: number, flagged: number) =>
  flagged === 0 ? `Read all ${total} pages.` : `Read ${total} pages. ${flagged} ${flagged === 1 ? 'page needs' : 'pages need'} a check.`;

export type SavedPage = { pageNo: number; text: string; source: 'layer' | 'ocr'; quality: number; kind: PageKind; links: PageLink[] };

// Kind and links of one page, worked out here from its text and the annotation urls: nothing the browser says about them is trusted.
export function describePage(text: string, urls: unknown): { kind: PageKind; links: PageLink[] } {
  const links = pageLinks(urls, text);
  return { kind: pageKind(checkPage(text), links.some(l => l.video)), links };
}

// Everything from the browser is checked again here; null when any page is not acceptable.
export function cleanPages(input: unknown, documentPages: number): SavedPage[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 50) return null;
  const seen = new Set<number>();
  const out: SavedPage[] = [];
  for (const p of input as Record<string, unknown>[]) {
    if (!p || typeof p !== 'object') return null;
    const { pageNo, text, source, quality, urls } = p;
    if (!Number.isInteger(pageNo) || (pageNo as number) < 1 || (pageNo as number) > documentPages || seen.has(pageNo as number)) return null;
    if (typeof text !== 'string' || text.length > MAX_TEXT) return null;
    if (source !== 'layer' && source !== 'ocr') return null;
    if (typeof quality !== 'number' || !(quality >= 0 && quality <= 1)) return null;
    seen.add(pageNo as number);
    const clean = text.replaceAll('\u0000', '');
    out.push({ pageNo: pageNo as number, text: clean, source, quality, ...describePage(clean, urls) });
  }
  return out;
}

export type ScannedPage = { pageNo: number; kind: PageKind; links: PageLink[] };

// A re-scan: only kind and links, no text. `kept` holds the saved text of pages whose text was read by OCR or AI,
// since the PDF's own text layer says nothing about those; the others are classified from the layer text the browser sent.
export function cleanScan(input: unknown, documentPages: number, kept: Map<number, string> = new Map()): ScannedPage[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 50) return null;
  const seen = new Set<number>();
  const out: ScannedPage[] = [];
  for (const p of input as Record<string, unknown>[]) {
    if (!p || typeof p !== 'object') return null;
    const { pageNo, text, urls } = p;
    if (!Number.isInteger(pageNo) || (pageNo as number) < 1 || (pageNo as number) > documentPages || seen.has(pageNo as number)) return null;
    if (typeof text !== 'string' || text.length > MAX_TEXT) return null;
    seen.add(pageNo as number);
    const links = pageLinks(urls, text);
    const own = kept.get(pageNo as number);
    out.push({ pageNo: pageNo as number, links, kind: pageKind(checkPage(own ?? text), links.some(l => l.video)) });
  }
  return out;
}
