// Browser side of adding a lecture PDF: the checks before upload and the state of one upload. Pure.
import { checkUpload } from './notes-rules.ts';

export type RejectCode = 'type' | 'too-big' | 'full' | 'duplicate' | 'unreadable';
export const REJECT_CHIP: Record<RejectCode, string> = {
  type: 'Not a PDF',
  'too-big': 'Over the 30 MB limit',
  full: 'Storage is full',
  duplicate: 'Already added',
  unreadable: 'Could not open',
};
export const UNREADABLE = 'We could not open that file. It may be damaged. Save it as a PDF again, then add it.';

export function checkFile(file: { name: string; type: string; size: number }, used: number) {
  const type = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : ''); // some phones send no type
  return checkUpload({ bytes: file.size, type, used });
}

export function cleanPdfBaseName(fileName: string): string {
  let s = fileName.trimEnd();
  if (s.toLowerCase().endsWith('.pdf')) s = s.slice(0, -4);
  s = s.replace(/[^\p{L}\p{N}._ -]/gu, '_').replace(/\.+/g, '.').replace(/\s+/g, ' ');
  while (s.startsWith('.')) s = s.slice(1);
  while (s.endsWith('.')) s = s.slice(0, -1);
  return s.trim().slice(0, 80) || 'lecture';
}

// notes/<user id>/<name>.pdf with a name the server's path rule accepts.
export function uploadPath(prefix: string, fileName: string): string {
  return `${prefix}${cleanPdfBaseName(fileName)}.pdf`;
}

export type UploadState =
  | { phase: 'idle' }
  | { phase: 'checking' | 'uploading' | 'saving'; name: string; percent: number }
  | { phase: 'rejected'; name: string; code: RejectCode; message: string }
  | { phase: 'error'; name: string; message: string }
  | { phase: 'done'; name: string; title: string; documentId: string; pages: number };

export type UploadEvent =
  | { type: 'pick'; name: string }
  | { type: 'upload' }
  | { type: 'progress'; percent: number }
  | { type: 'saving' }
  | { type: 'rejected'; code: RejectCode; message: string }
  | { type: 'error'; message: string }
  | { type: 'done'; title: string; documentId: string; pages: number }
  | { type: 'reset' };

export function uploadReducer(s: UploadState, e: UploadEvent): UploadState {
  if (e.type === 'reset') return { phase: 'idle' };
  if (e.type === 'pick') return { phase: 'checking', name: e.name, percent: 0 };
  if (s.phase === 'idle' || s.phase === 'rejected' || s.phase === 'error' || s.phase === 'done') return s;
  switch (e.type) {
    case 'upload': return { phase: 'uploading', name: s.name, percent: 0 };
    case 'progress': return s.phase === 'uploading' ? { ...s, percent: Math.max(s.percent, Math.min(100, Math.round(e.percent))) } : s;
    case 'saving': return { phase: 'saving', name: s.name, percent: 100 };
    case 'rejected': return { phase: 'rejected', name: s.name, code: e.code, message: e.message };
    case 'error': return { phase: 'error', name: s.name, message: e.message };
    case 'done': return { phase: 'done', name: s.name, title: e.title, documentId: e.documentId, pages: e.pages };
    default: return s;
  }
}

// The server's duplicate and full messages come back as plain text; the chip follows the text.
export function codeForMessage(message: string): RejectCode | null {
  if (message.startsWith('This is the same file')) return 'duplicate';
  if (message.startsWith('Delete a lecture')) return 'full';
  if (message.startsWith('Files can be up to')) return 'too-big';
  if (message.startsWith('Only PDF files')) return 'type';
  return null;
}
