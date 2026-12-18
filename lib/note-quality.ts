// Per-page check of a pdf.js text layer. Pure: runs under node --test.

export type PageReason = 'ok' | 'blank' | 'title-only' | 'little-text' | 'gibberish';
export type PageCheck = { quality: number; flagged: boolean; reason: PageReason };
export type PageKind = 'clean' | 'little-text' | 'picture' | 'video';

// What kind of slide this is. A video link wins. A picture slide has nothing beyond maybe a title (never invent text for it).
export function pageKind(check: PageCheck, hasVideo: boolean): PageKind {
  if (hasVideo) return 'video';
  if (check.reason === 'blank' || check.reason === 'title-only') return 'picture';
  return check.reason === 'ok' ? 'clean' : 'little-text';
}

const MIN_WORDS = 12; // fewer words than this is a picture page with a caption or labels
const MIN_REAL = 0.6; // below this share of real-looking words (after penalties) the layer is broken
const JUNK_CHARS = /[�\p{Co}\p{Cc}~^`]/gu;

const squash = (line: string) => line.replace(/\s+/g, ' ').trim();

function realLooking(word: string): boolean {
  if (/\d/.test(word)) return true; // 3x3, ITS67204, 6.67%
  if (word.length === 1) return /^[aAI]$/.test(word);
  if (word.length === 2) return true; // Dr, Mr, ms
  if (/(.)\1{3}/.test(word)) return false;
  if (/[^aeiouy]{6,}/i.test(word)) return false;
  if (/[aeiouy]/i.test(word)) return true;
  // No vowel: fine for an acronym such as CNN, CNNs or HTTPS, not for Cnvltnl.
  return /^[A-Z]{2,6}$/.test(word.replace(/s$/, ''));
}

// A running header or footer differs only by a page number, so compare lines without one.
// Only long lines: a short "Topic 3" must not look like "Topic 4".
const lineKey = (line: string) => {
  let l = squash(line);
  if (l.length >= 40) {
    l = l.replace(/^\d{1,3}\s+/, '');
    const lastSpace = l.lastIndexOf(' ');
    if (lastSpace > 0 && /^\d{1,3}$/.test(l.slice(lastSpace + 1))) {
      l = l.slice(0, lastSpace);
    }
  }
  return l.toLowerCase();
};

// Lines that repeat on most pages (a running header or footer). Pass them to checkPage so a
// picture page that keeps only the header and a title is not mistaken for a text page.
export function repeatedLines(pages: string[]): string[] {
  if (pages.length < 3) return [];
  const seen = new Map<string, { n: number; lines: Set<string> }>();
  for (const page of pages) {
    const here = new Map<string, string>();
    for (const raw of page.split('\n')) {
      const line = squash(raw);
      if (line && !/^\d+$/.test(line)) here.set(lineKey(line), line);
    }
    for (const [key, line] of here) {
      const e = seen.get(key) ?? { n: 0, lines: new Set<string>() };
      e.n++;
      e.lines.add(line);
      seen.set(key, e);
    }
  }
  const need = Math.max(3, Math.ceil(pages.length * 0.6));
  return [...seen.values()].filter(e => e.n >= need).flatMap(e => [...e.lines]);
}

const MIN_PREFIX = 20; // a long header glued to the start of a line is cut off; a short phrase is left alone

// The page's own text: repeated header and footer lines removed (also when one starts a line).
export function stripRepeated(text: string, boilerplate: string[]): string {
  if (boilerplate.length === 0) return text;
  const keys = new Set(boilerplate.map(lineKey));
  const heads = boilerplate.map(squash).filter(b => b.length >= MIN_PREFIX);
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    let line = squash(raw);
    if (!line || keys.has(lineKey(line))) continue;
    const head = heads.find(h => line.startsWith(h) && line.length > h.length);
    if (head) line = line.slice(head.length).trim();
    if (line) out.push(line);
  }
  return out.join('\n');
}

const IS_WORD_CHAR = /[\p{L}\p{N}]/u;

function trimEdgePunct(token: string): string {
  const chars = [...token];
  let start = 0;
  let end = chars.length;
  while (start < end && !IS_WORD_CHAR.test(chars[start])) start++;
  while (end > start && !IS_WORD_CHAR.test(chars[end - 1])) end--;
  return chars.slice(start, end).join('');
}

export function checkPage(text: string, opts: { boilerplate?: string[] } = {}): PageCheck {
  const lines = stripRepeated(text, opts.boilerplate ?? []).split('\n').filter(Boolean);
  const words: string[] = [];
  for (const line of lines) {
    for (const token of line.split(/[\s/|]+/)) {
      // Edge punctuation and bullets do not count; the inside of a word stays.
      const word = trimEdgePunct(token);
      if (/\p{L}/u.test(word)) words.push(word);
    }
  }
  const out = (quality: number, reason: PageReason): PageCheck =>
    ({ quality: Math.round(quality * 100) / 100, flagged: reason !== 'ok', reason });

  if (words.length === 0) return out(0.1, 'blank');

  const visible = lines.join('').replace(/\s/g, '');
  const junk = (visible.match(JUNK_CHARS) ?? []).length / Math.max(1, visible.length);
  const real = words.filter(realLooking).length / words.length;
  const single = words.filter(w => w.length === 1 && !/^[aAI]$/.test(w)).length / words.length;
  const quality = real * (1 - Math.min(1, single * 2)) * (1 - Math.min(1, junk * 4));

  if (junk > 0.15) return out(Math.min(quality, 0.3), 'gibberish');
  if (words.length < MIN_WORDS) return out(lines.length <= 2 ? 0.3 : 0.4, lines.length <= 2 ? 'title-only' : 'little-text');
  if (quality < MIN_REAL) return out(Math.min(quality, 0.45), 'gibberish');
  return out(quality, 'ok');
}
