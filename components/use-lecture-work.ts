'use client';

import { useCallback, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { finalizeUpload, finishedReading, uploadInfo } from '@/app/(app)/notes/actions';
import { JOBS_EVENT } from '@/lib/notes-events';
import { readingLabel, summary } from '@/lib/notes-read';
import { stageTitle } from '@/lib/notes-rules';
import { UNREADABLE, checkFile, codeForMessage, uploadPath, uploadReducer } from '@/lib/upload-flow';
import { countPages, readLecture } from './lecture-reader';

export type Info = { used: number; prefix: string; viaBlob: boolean; unread: { id: string; title: string; pages: number }[] };
export type Reading = { phase: 'idle' } | { phase: 'reading'; title: string; label: string; percent: number } | { phase: 'done' | 'error'; title: string; text: string };

const IDLE: Reading = { phase: 'idle' };

// Sends the PDF through our own server route (local storage in dev, or proxy fallback when Blob PUT is blocked in preview).
function sendViaRoute(url: string, path: string, file: File, onPercent: (n: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${url}?name=${encodeURIComponent(path.split('/').pop()!)}`);
    xhr.setRequestHeader('Content-Type', 'application/pdf');
    xhr.upload.onprogress = e => e.lengthComputable && onPercent((e.loaded / e.total) * 100);
    xhr.onerror = () => reject(new Error('network'));
    xhr.onload = () => {
      const body = (() => { try { return JSON.parse(xhr.responseText) as { pathname?: string; error?: string }; } catch { return {}; } })();
      if (xhr.status === 200 && body.pathname) resolve(body.pathname);
      else reject(new Error(body.error ?? `Upload failed (${xhr.status}).`));
    };
    xhr.send(file);
  });
}

async function uploadFileToStorage(
  info: Info,
  file: File,
  path: string,
  onPercent: (n: number) => void,
): Promise<string> {
  if (!info.viaBlob) {
    return sendViaRoute('/api/notes/upload-dev', path, file, onPercent);
  }
  try {
    const { upload: toBlob } = await import('@vercel/blob/client');
    const result = await toBlob(path, file, {
      access: 'private',
      handleUploadUrl: '/api/notes/upload',
      contentType: 'application/pdf',
      clientPayload: JSON.stringify({ bytes: file.size }),
      multipart: file.size > 8 * 1024 * 1024,
      onUploadProgress: e => onPercent(e.percentage),
    });
    return result.pathname;
  } catch (blobErr) {
    const msg = (blobErr as Error).message || '';
    if (codeForMessage(msg)) throw blobErr;
    console.warn('Direct Blob upload fell back to proxy route:', msg);
    return sendViaRoute('/api/notes/upload-proxy', path, file, onPercent);
  }
}

export function useLectureWork() {
  const router = useRouter();
  const [upload, dispatch] = useReducer(uploadReducer, { phase: 'idle' });
  const [info, setInfo] = useState<Info | null>(null);
  const [infoError, setInfoError] = useState(false);
  const [reading, setReading] = useState<Reading>(IDLE);
  const busy = useRef(false); // an upload or a reading is running

  const loadInfo = useCallback(async () => {
    setInfoError(false);
    try {
      const r = await uploadInfo();
      if (r.ok) setInfo(r); else setInfoError(true);
    } catch { setInfoError(true); }
  }, []);

  const read = useCallback(async (documentId: string, title: string) => {
    setReading({ phase: 'reading', title, label: readingLabel(1, 1), percent: 0 });
    try {
      const r = await readLecture(documentId, p => setReading({ phase: 'reading', title, label: readingLabel(p.page, p.total, p.closer), percent: Math.round((p.step / p.steps) * 100) }));
      const done = await finishedReading(documentId);
      if (!done.ok) throw new Error(done.message);
      setReading({ phase: 'done', title, text: summary(r.total, r.flagged) });
      window.dispatchEvent(new Event(JOBS_EVENT)); // the notes start by themselves
    } catch {
      setReading({ phase: 'error', title, text: 'Reading stopped. Your lecture is saved. It carries on the next time you open Whiz.' });
    }
    busy.current = false;
    router.refresh();
    loadInfo();
  }, [router, loadInfo]);

  const dismissReading = useCallback(() => setReading(IDLE), []);

  const startRead = useCallback((documentId: string, title: string) => {
    if (busy.current) return;
    busy.current = true;
    void read(documentId, title);
  }, [read]);

  const choose = useCallback(async (file: File, subjectId: string) => {
    if (busy.current || !info) return;
    dispatch({ type: 'pick', name: file.name });
    const check = checkFile(file, info.used);
    if (!check.ok) return dispatch({ type: 'rejected', code: check.code, message: check.message });
    busy.current = true;
    let pages: number;
    try { pages = await countPages(file); } catch (e) {
      console.error('countPages failed', e);
      busy.current = false;
      return dispatch({ type: 'rejected', code: 'unreadable', message: UNREADABLE });
    }
    dispatch({ type: 'upload' });
    try {
      const path = uploadPath(info.prefix, file.name);
      const onPercent = (n: number) => dispatch({ type: 'progress', percent: n });
      const pathname = await uploadFileToStorage(info, file, path, onPercent);
      dispatch({ type: 'saving' });
      const done = await finalizeUpload({ subjectId, blobPath: pathname, fileName: file.name, pages });
      if (!done.ok) {
        busy.current = false;
        const code = codeForMessage(done.message);
        dispatch(code ? { type: 'rejected', code, message: done.message } : { type: 'error', message: done.message });
        return loadInfo();
      }
      const title = stageTitle(file.name);
      dispatch({ type: 'done', title, documentId: done.documentId, pages });
      router.refresh();
      busy.current = false;
      void loadInfo();
      startRead(done.documentId, title);
    } catch (e) {
      busy.current = false;
      const message = (e as Error).message;
      const code = codeForMessage(message);
      dispatch(code ? { type: 'rejected', code, message } : { type: 'error', message: 'The upload paused. Nothing was lost. Try again.' });
    }
  }, [info, router, loadInfo, startRead]);

  return { upload, info, infoError, reading, loadInfo, choose, startRead, resetUpload: () => dispatch({ type: 'reset' }), dismissReading, isBusy: () => busy.current };
}
