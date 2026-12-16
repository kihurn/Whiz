// What the notes screens show, worked out from saved page text. Pure: runs under node --test.
import { checkPage, repeatedLines, stripRepeated, type PageKind, type PageReason } from './note-quality.ts';
import { isFlagged } from './notes-read.ts';

const TITLE_MAX = 60;
const PILL_MAX = 22;
// A number with a unit or a percent sign.
const MEASURE = /\d\s*(?:%|°C|(?:kg|mg|µg|g|km|cm|mm|µm|nm|mL|ml|L|ms|Hz|kHz|mV|years?|months?|weeks?|days?|hours?|billion|million|thousand)(?!\p{L}))/u;

const cut = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, '').trimEnd() || s.slice(0, max - 1)}…`);

// First line that is not a running header, or "Page N".
export function pageTitle(text: string, pageNo: number, boilerplate: string[] = []): string {
  for (const line of stripRepeated(text, boilerplate).split('\n')) {
    if (/[\p{L}\p{N}]/u.test(line)) return cut(line, TITLE_MAX);
  }
  return `Page ${pageNo}`;
}

export const pillLabel = (title: string) => cut(title, PILL_MAX);

// One title per page, with the lines that repeat on most pages ignored.
export function pageTitles(texts: string[]): string[] {
  const boilerplate = repeatedLines(texts);
  return texts.map((t, i) => pageTitle(t, i + 1, boilerplate));
}

export type ChipKind = 'clean' | 'check' | 'edited' | 'ai' | 'picture' | 'video' | 'little';
export const CHIP_WORD: Record<ChipKind, string> = {
  clean: 'Looks good', check: 'Check this', edited: 'Edited', ai: 'Read with AI',
  picture: 'Picture slide: add a note if it matters', video: 'Video link', little: 'Little text: check',
};
export const THUMB_WORD: Record<ChipKind, string> = { clean: 'Good', check: 'Check', edited: 'Edited', ai: 'AI read', picture: 'Picture', video: 'Video', little: 'Little text' };
// Chips that ask the owner to look: they get the amber colour.
export const NEEDS_LOOK: ChipKind[] = ['check', 'picture', 'little'];

export function chipKind(source: string, quality: number, kind: PageKind = 'clean'): ChipKind {
  if (source === 'edited') return 'edited';
  if (source === 'ai') return 'ai';
  if (kind === 'video') return 'video';
  if (kind === 'picture') return 'picture';
  if (kind === 'little-text') return 'little';
  return isFlagged(quality) ? 'check' : 'clean';
}

// The text a generator may use for a page, or null. A picture slide has no reviewed text until the owner writes a note
// (source 'edited'), so nothing is ever made up from its title; an empty page gives null too.
// A few words with real measurements under the title are content ("Brain weight / 350g 1000g"), not a picture slide.
export function generatorText(page: { text: string; source: string; kind: string }): string | null {
  const text = page.text.trim();
  if (!text) return null;
  const pictureLike = page.kind === 'picture' || checkPage(text).reason === 'title-only'; // a video slide with only a title counts too
  return pictureLike && page.source !== 'edited' && !MEASURE.test(text.split('\n').slice(1).join('\n')) ? null : text;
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

// Each picture goes with the first section written from its page; a picture of a page no section uses is not shown.
export function attachFigures<S extends { sourcePages: number[] }, F extends { pageNo: number }>(sections: S[], figures: F[]): (S & { figures: F[] })[] {
  const out = sections.map(s => ({ ...s, figures: [] as F[] }));
  for (const f of figures) out.find(s => s.sourcePages.includes(f.pageNo))?.figures.push(f);
  return out;
}

export type QuestionSource = { sectionId: string; pageNumber: number };
// The optional source of a question; null when it is missing or not usable.
export function readSource(input: unknown): QuestionSource | null {
  if (!input || typeof input !== 'object') return null;
  const { sectionId, pageNumber } = input as Record<string, unknown>;
  if (typeof sectionId !== 'string' || sectionId === '' || !Number.isInteger(pageNumber) || (pageNumber as number) < 1) return null;
  return { sectionId, pageNumber: pageNumber as number };
}
