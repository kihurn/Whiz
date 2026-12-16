// What the notes screens show, worked out from saved page text. Pure: runs under node --test.
import { checkPage, repeatedLines, type PageReason } from './note-quality.ts';
import { isFlagged } from './notes-read.ts';

const TITLE_MAX = 60;
const PILL_MAX = 22;

const cut = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, '').trimEnd() || s.slice(0, max - 1)}…`);

// First line that is not a running header, or "Page N".
export function pageTitle(text: string, pageNo: number, boilerplate: string[] = []): string {
  const skip = new Set(boilerplate.map(l => l.replace(/\s+/g, ' ').trim()));
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (line && !skip.has(line) && /[\p{L}\p{N}]/u.test(line)) return cut(line, TITLE_MAX);
  }
  return `Page ${pageNo}`;
}

export const pillLabel = (title: string) => cut(title, PILL_MAX);

// One title per page, with the lines that repeat on most pages ignored.
export function pageTitles(texts: string[]): string[] {
  const boilerplate = repeatedLines(texts);
  return texts.map((t, i) => pageTitle(t, i + 1, boilerplate));
}

export type ChipKind = 'clean' | 'check' | 'edited' | 'ai';
export const CHIP_WORD: Record<ChipKind, string> = { clean: 'Clean', check: 'Check this', edited: 'Edited', ai: 'Read with AI' };
export const THUMB_WORD: Record<ChipKind, string> = { clean: 'Clean', check: 'Check', edited: 'Edited', ai: 'AI read' };

export function chipKind(source: string, quality: number): ChipKind {
  if (source === 'edited') return 'edited';
  if (source === 'ai') return 'ai';
  return isFlagged(quality) ? 'check' : 'clean';
}

const WHY: Record<PageReason, string> = {
  ok: 'Please look this page over.',
  blank: 'No text was found on this page.',
  'title-only': 'Mostly a picture, only a few words found.',
  'little-text': 'Very little text was found. It may be mostly a picture.',
  gibberish: 'The text looks jumbled.',
};
export const whyFlagged = (text: string, boilerplate: string[] = []) => WHY[checkPage(text, { boilerplate }).reason];

export type DocStatus = 'unread' | 'review' | 'reviewed';
// unread: reading did not finish (fewer saved pages than pages in the PDF).
export function docStatus(d: { pages: number; saved: number; reviewed: boolean }): DocStatus {
  if (d.saved < d.pages) return 'unread';
  return d.reviewed ? 'reviewed' : 'review';
}

// Which section is under the bar: the last one whose top has passed the line, else the first.
export function activeIndex(tops: number[], line: number): number {
  let at = 0;
  tops.forEach((top, i) => { if (top <= line) at = i; });
  return at;
}

export type QuestionSource = { subtopicId: string; pageNumber: number };
// The optional source of a question; null when it is missing or not usable.
export function readSource(input: unknown): QuestionSource | null {
  if (!input || typeof input !== 'object') return null;
  const { subtopicId, pageNumber } = input as Record<string, unknown>;
  if (typeof subtopicId !== 'string' || subtopicId === '' || !Number.isInteger(pageNumber) || (pageNumber as number) < 1) return null;
  return { subtopicId, pageNumber: pageNumber as number };
}
