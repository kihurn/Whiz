// Links found on a lecture page (PDF link annotations and URLs in the text). Pure: runs under node --test.
// Nothing here fetches a URL: a link is only recognised by its host.

export type PageLink = { url: string; host: string; video: boolean };

// A host matches when it is one of these or a subdomain of one (m.youtube.com, player.vimeo.com).
export const VIDEO_HOSTS = [
  'youtube.com', 'youtu.be', 'youtube-nocookie.com', 'vimeo.com', 'dailymotion.com', 'dai.ly', 'twitch.tv',
  'wistia.com', 'wi.st', 'loom.com', 'panopto.com', 'panopto.eu', 'echo360.org', 'echo360.org.uk', 'kaltura.com', 'brightcove.net',
  'tiktok.com', 'bilibili.com', 'b23.tv', 'ted.com', 'vidyard.com', 'streamable.com', 'cloudflarestream.com',
];

const MAX_URL = 2000;
const MAX_LINKS = 20;

export const isVideoHost = (host: string) => VIDEO_HOSTS.some(h => host === h || host.endsWith(`.${h}`));

// Only http and https are kept; anything else (javascript:, data:, file:, mailto:) is dropped.
export function cleanLink(raw: unknown): PageLink | null {
  if (typeof raw !== 'string' || raw.length > MAX_URL) return null;
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (!host.includes('.')) return null;
  return { url: u.href, host, video: isVideoHost(host) };
}

const TRAILING_PUNCT = new Set(['.', ',', ';', ':', '!', '?']);

function trimTrailingPunct(url: string): string {
  let end = url.length;
  while (end > 0 && TRAILING_PUNCT.has(url[end - 1])) end--;
  return url.slice(0, end);
}

// shortcut: a URL that pdf.js split over two lines is cut at the break; upgrade if real decks do this.
export function extractUrls(text: string): string[] {
  return (text.match(/https?:\/\/[^\s<>"'\])]+/gi) ?? []).map(trimTrailingPunct);
}

// Annotation urls first, then urls in the text; duplicates dropped, at most 20.
export function pageLinks(urls: unknown, text: string): PageLink[] {
  const found = [...(Array.isArray(urls) ? urls : []), ...extractUrls(text)];
  const out = new Map<string, PageLink>();
  for (const raw of found) {
    const l = cleanLink(raw);
    if (l && !out.has(l.url)) out.set(l.url, l);
    if (out.size >= MAX_LINKS) break;
  }
  return [...out.values()];
}

// Stored links read back from the database; anything malformed is dropped and the video flag is recomputed.
export const readLinks = (json: unknown): PageLink[] =>
  (Array.isArray(json) ? json : []).flatMap(l => { const c = cleanLink((l as { url?: unknown } | null)?.url); return c ? [c] : []; });

// A long url shown short: host and the start of the path.
export function shortUrl(url: string, max = 48): string {
  const s = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}
