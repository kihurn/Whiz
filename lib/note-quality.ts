// Per-page check of a pdf.js text layer. Pure: runs under node --test.

export type PageReason = 'ok' | 'blank' | 'title-only' | 'little-text' | 'gibberish';
export type PageCheck = { quality: number; flagged: boolean; reason: PageReason };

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

// Lines that repeat on most pages (a running header or footer). Pass them to checkPage so a
// picture page that keeps only the header and a title is not mistaken for a text page.
export function repeatedLines(pages: string[]): string[] {
  if (pages.length < 3) return [];
  const seen = new Map<string, number>();
  for (const page of pages) {
    for (const line of new Set(page.split('\n').map(squash))) {
      if (line && !/^\d+$/.test(line)) seen.set(line, (seen.get(line) ?? 0) + 1);
    }
  }
  const need = Math.max(3, Math.ceil(pages.length * 0.6));
  return [...seen].filter(([, n]) => n >= need).map(([line]) => line);
}

export function checkPage(text: string, opts: { boilerplate?: string[] } = {}): PageCheck {
  const skip = new Set((opts.boilerplate ?? []).map(squash));
  const lines = text.split('\n').map(squash).filter(l => l && !skip.has(l));
  const words: string[] = [];
  for (const line of lines) {
    for (const token of line.split(/[\s/|]+/)) {
      // Edge punctuation and bullets do not count; the inside of a word stays.
      const word = token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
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
