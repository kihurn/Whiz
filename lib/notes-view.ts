// What the notes screens show, worked out from saved page text. Pure: runs under node --test.
import { checkPage, type PageKind, type PageReason } from './note-quality.ts';
import { isFlagged } from './notes-read.ts';

// A number with a unit or a percent sign.
const MEASURE = /\d\s*(?:%|°C|(?:kg|mg|µg|g|km|cm|mm|µm|nm|mL|ml|L|ms|Hz|kHz|mV|years?|months?|weeks?|days?|hours?|billion|million|thousand)(?!\p{L}))/u;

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

// Each picture goes with the first section written from its page; a picture of a page no section uses is not shown.
export function attachFigures<S extends { sourcePages: number[] }, F extends { pageNo: number }>(sections: S[], figures: F[]): (S & { figures: F[] })[] {
  const out = sections.map(s => ({ ...s, figures: [] as F[] }));
  for (const f of figures) out.find(s => s.sourcePages.includes(f.pageNo))?.figures.push(f);
  return out;
}

export type DocPageMeta = { pageNo: number; kind: string; links: { url: string; host: string; video: boolean }[] };

function buildOwnerFinder(sections: { sourcePages: number[] }[]): (pageNo: number) => number {
  const sortedStarts = sections.map(s => (s.sourcePages.length ? Math.min(...s.sourcePages) : Number.MAX_SAFE_INTEGER));
  return (pageNo: number) => {
    const direct = sections.findIndex(s => s.sourcePages.includes(pageNo));
    if (direct !== -1) return direct;
    if (pageNo <= 1) return -1; // never pull cover slide into body sections unless cited
    let candidate = -1;
    for (let i = 0; i < sortedStarts.length; i++) {
      if (sortedStarts[i] <= pageNo) candidate = i;
    }
    return candidate;
  };
}

function collectVideosForPages(relatedPages: number[], linkMap: Map<number, DocPageMeta['links']>): DocPageMeta['links'] {
  const videos: DocPageMeta['links'] = [];
  const seenUrls = new Set<string>();
  for (const pageNo of relatedPages) {
    for (const link of linkMap.get(pageNo) ?? []) {
      if (link.video && !seenUrls.has(link.url)) {
        seenUrls.add(link.url);
        videos.push(link);
      }
    }
  }
  return videos;
}

// For the unified document view: attaches kept figures AND bridges diagram/video slides that sit between
// adjacent sections (like pure-diagram slides skipped by text extraction) so visual context stays intact.
export function attachDocumentVisuals<
  S extends { sourcePages: number[] },
  F extends { pageNo: number },
>(
  sections: S[],
  figures: F[],
  pages: DocPageMeta[],
): (S & { figures: F[]; visualPages: number[]; relatedPages: number[]; videos: DocPageMeta['links'] })[] {
  if (sections.length === 0) return [];
  const ownerIndex = buildOwnerFinder(sections);
  const out = sections.map(s => ({
    ...s,
    figures: [] as F[],
    visualPages: [] as number[],
    relatedPages: [...s.sourcePages],
    videos: [] as DocPageMeta['links'],
  }));

  const figPages = new Set<number>();
  for (const f of figures) {
    const idx = ownerIndex(f.pageNo);
    if (idx === -1) continue;
    out[idx].figures.push(f);
    figPages.add(f.pageNo);
    if (!out[idx].relatedPages.includes(f.pageNo)) out[idx].relatedPages.push(f.pageNo);
  }

  for (const p of pages) {
    const idx = ownerIndex(p.pageNo);
    if (idx === -1) continue;
    if ((p.kind === 'picture' || p.kind === 'video') && !out[idx].relatedPages.includes(p.pageNo)) {
      out[idx].relatedPages.push(p.pageNo);
    }
    if (p.kind === 'picture' && !figPages.has(p.pageNo) && !out[idx].visualPages.includes(p.pageNo)) {
      out[idx].visualPages.push(p.pageNo);
    }
  }

  const linkMap = new Map(pages.map(p => [p.pageNo, p.links]));
  for (const item of out) {
    item.relatedPages.sort((a, b) => a - b);
    item.visualPages.sort((a, b) => a - b);
    item.videos = collectVideosForPages(item.relatedPages, linkMap);
  }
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
