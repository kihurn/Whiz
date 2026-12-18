// Lecture upload rules. Pure: runs under node --test.

export const MB = 1024 * 1024;
export const MAX_FILE = 30 * MB; // per PDF
export const CAP = 700 * MB; // whole app, under the 1 GB free tier

export const TOO_BIG = 'Files can be up to 30 MB. In PowerPoint, choose Save as PDF, pick Minimum size, then add it again.';
export const STORAGE_FULL = 'Delete a lecture you no longer need to make room.';
export const NOT_PDF = 'Only PDF files can be added. In PowerPoint, choose Save as PDF, then add it again.';
export const duplicateMessage = (stage: string) => `This is the same file as “${stage}”, so we kept the first one.`;

export type UploadCheck =
  | { ok: true }
  | { ok: false; code: 'type' | 'too-big' | 'full'; message: string };

export function checkUpload(f: { bytes: number; type: string; used: number }): UploadCheck {
  if (f.type !== 'application/pdf' || !Number.isFinite(f.bytes) || f.bytes <= 0) return { ok: false, code: 'type', message: NOT_PDF };
  if (f.bytes > MAX_FILE) return { ok: false, code: 'too-big', message: TOO_BIG };
  if (f.used + f.bytes > CAP) return { ok: false, code: 'full', message: STORAGE_FULL };
  return { ok: true };
}

export function storageMeter(used: number) {
  const percent = Math.min(100, Math.round((used / CAP) * 100));
  const state = used <= 0 ? 'empty' : used >= CAP ? 'full' : used >= CAP * 0.8 ? 'almost' : 'normal';
  return { used, cap: CAP, percent, state } as { used: number; cap: number; percent: number; state: 'empty' | 'normal' | 'almost' | 'full' };
}

// Every file lives under its owner's folder, so a path alone says whose it is.
export const pathPrefix = (userId: string) => `notes/${userId}/`;

export function ownsPath(path: unknown, userId: string): path is string {
  if (typeof path !== 'string' || userId === '' || !path.startsWith(pathPrefix(userId))) return false;
  const name = path.slice(pathPrefix(userId).length);
  return /^[^/\\]+\.pdf$/.test(name) && !name.includes('..');
}

export function cleanSubjectName(raw: unknown): string | null {
  if (typeof raw !== 'string' || /\p{Cc}/u.test(raw)) return null;
  const name = raw.replace(/\s+/g, ' ').trim();
  return name.length >= 1 && name.length <= 60 ? name : null;
}

function stripCopySuffixes(input: string): string {
  let out = input.trimEnd();
  while (out.length > 0) {
    if (/\(\d{1,2}\)$/.test(out)) {
      out = out.slice(0, out.lastIndexOf('(')).trimEnd();
      continue;
    }
    const copyMatch = /(?:^|[\s\-–])\(?copy\)?$/i.exec(out);
    if (copyMatch) {
      let end = copyMatch.index;
      while (end > 0 && (out[end - 1] === ' ' || out[end - 1] === '-' || out[end - 1] === '–')) {
        end--;
      }
      out = out.slice(0, end).trimEnd();
      continue;
    }
    break;
  }
  return out;
}

// A default stage title from the file name: no extension, no copy suffix, underscores as spaces.
export function stageTitle(fileName: string): string {
  let base = fileName.trimEnd();
  if (base.toLowerCase().endsWith('.pdf')) base = base.slice(0, -4);
  base = stripCopySuffixes(base.replace(/_/g, ' '))
    .replace(/\s+/g, ' ').trim().slice(0, 80).trim();
  return base || 'Lecture';
}
