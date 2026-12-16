'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { deleteLecture, markReviewed, saveEditedPage } from '@/app/(app)/notes/actions';
import { CHIP_WORD, THUMB_WORD, chipKind, type ChipKind } from '@/lib/notes-view';
import { BackLink } from './back-link';
import { ICONS } from './notes-icons';
import { PageImage } from './page-image';
import { PageZoom } from './page-zoom';

type Row = { pageNo: number; text: string; source: 'layer' | 'ocr' | 'ai' | 'edited'; quality: number; why: string };
type Doc = { id: string; title: string; pages: number; reviewed: boolean; subjectId: string };
type Saving = 'saved' | 'dirty' | 'saving' | 'error';

const SAVE_AFTER_MS = 800;
const chipClass = (k: ChipKind) => (k === 'check' ? 'chip check' : 'chip ok');

export function ReviewView({ doc, rows, start }: { doc: Doc; rows: Row[]; start: number }) {
  const router = useRouter();
  const [at, setAt] = useState(start - 1);
  const [text, setText] = useState(() => rows.map(r => r.text));
  const [source, setSource] = useState(() => rows.map(r => r.source));
  const [saving, setSaving] = useState<Saving>('saved');
  const [problem, setProblem] = useState('');
  const [delProblem, setDelProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const del = useRef<HTMLDialogElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dirty = useRef<number | null>(null); // the page index with unsaved typing
  const latest = useRef(text);

  const kinds = rows.map((r, i) => chipKind(source[i], r.quality));
  const flagged = kinds.filter(k => k === 'check').length;
  const kind = kinds[at];

  const flush = async () => {
    clearTimeout(timer.current);
    const i = dirty.current;
    if (i === null) return true;
    dirty.current = null;
    setSaving('saving');
    try {
      const r = await saveEditedPage(doc.id, i + 1, latest.current[i]);
      if (!r.ok) throw new Error(r.message);
      setSource(s => s.map((v, j) => (j === i ? 'edited' : v)));
      setSaving(dirty.current === null ? 'saved' : 'dirty');
      return true;
    } catch {
      dirty.current = i;
      setSaving('error');
      return false;
    }
  };
  const flushRef = useRef(flush);
  useEffect(() => { flushRef.current = flush; });
  useEffect(() => () => { void flushRef.current(); }, []); // leaving the screen keeps the typing

  const edit = (value: string) => {
    setText(t => t.map((v, i) => (i === at ? value : v)));
    latest.current = latest.current.map((v, i) => (i === at ? value : v));
    dirty.current = at;
    setSaving('dirty');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
  };
  const go = async (i: number) => { await flush(); setAt(i); setProblem(''); };

  const finish = async () => {
    if (busy || !(await flush())) return;
    setBusy(true);
    setProblem('');
    const r = await markReviewed(doc.id).catch(() => null);
    if (!r?.ok) { setBusy(false); return setProblem(r?.message ?? 'We could not save that. Nothing was lost, so try again.'); }
    router.push(`/notes/${doc.subjectId}/sources`);
    router.refresh();
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setDelProblem('');
    const r = await deleteLecture(doc.id).catch(() => null);
    if (!r?.ok) { setBusy(false); return setDelProblem(r?.message ?? 'We could not delete it. Nothing was lost, so try again.'); }
    del.current?.close();
    router.push(`/notes/${doc.subjectId}/sources`);
    router.refresh();
  };

  return (
    <div className="wide">
      <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-[calc(140px+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2">
          <BackLink href={`/notes/${doc.subjectId}/sources`} label="Back to manage sources" />
          <p className="sub min-w-0 flex-1 truncate text-sm">Manage sources</p>
          <button type="button" className="link" onClick={() => { setDelProblem(''); del.current?.showModal(); }}>Delete lecture</button>
        </div>
        <div>
          <h1>Review: {doc.title}</h1>
          <p className="sub text-sm">{doc.pages} {doc.pages === 1 ? 'page' : 'pages'}{doc.reviewed ? ' · Reviewed' : ''}</p>
        </div>

        <div className="card meta px-4 py-3">
          <span className="text-sm"><b>{flagged} flagged {flagged === 1 ? 'page' : 'pages'}</b><br /><span className="sub">Read them all at once. Available after AI is approved.</span></span>
          <button type="button" className="btn small" disabled>{ICONS.spark}Read all flagged pages</button>
        </div>

        <div className="strip" role="group" aria-label="Pages">
          {rows.map((r, i) => (
            <button key={r.pageNo} type="button" className="thumb" aria-current={i === at ? 'true' : undefined} aria-label={`Page ${r.pageNo}, ${THUMB_WORD[kinds[i]]}`} onClick={() => void go(i)}>
              <PageImage documentId={doc.id} pageNo={r.pageNo} label="" maxPx={140} />
              <span className="block">{r.pageNo}</span>
              <span className={`q ${kinds[i] === 'check' ? 'check' : 'ok'}`}>{THUMB_WORD[kinds[i]]}</span>
            </button>
          ))}
        </div>

        <div className="pair">
          <PageZoom documentId={doc.id} pageNo={at + 1} hint="Tap to enlarge" />
          <div className="flex flex-col gap-3">
            <div className="meta"><h2 className="text-[1.1rem]">Page {at + 1} text</h2><span className={chipClass(kind)}>{kind === 'check' ? ICONS.look : ICONS.check}{CHIP_WORD[kind]}</span></div>
            {kind === 'check' && <p className="text-sm" style={{ color: '#7A4E07' }}><b>Why:</b> {rows[at].why}</p>}
            <textarea className={`ta${kind === 'check' ? ' check' : ''}`} aria-label={`Text of page ${at + 1}`} value={text[at]} onChange={e => edit(e.target.value)} onBlur={() => void flush()} />
            <div className="meta">
              <span className="saved" role="status">
                {saving === 'saved' && <>{ICONS.check}Saved</>}
                {saving === 'dirty' && <span className="sub">Typing…</span>}
                {saving === 'saving' && <span className="sub">Saving…</span>}
                {saving === 'error' && <span style={{ color: '#7A4E07' }}>Not saved yet. Your text is still here.</span>}
              </span>
              {kind === 'check' && <button type="button" className="btn small" disabled>{ICONS.spark}Read with AI</button>}
            </div>
            {kind === 'check' && <p className="sub text-sm">Read with AI is available after AI is approved.</p>}
            <div className="card flex flex-col gap-2 px-4 py-3">
              <h3 className="font-[family-name:var(--font-display)] font-extrabold">Figure on this page</h3>
              <p className="sub text-sm">Marking a figure on the page and describing it come in a later step.</p>
              <button type="button" className="btn small self-start" disabled>{ICONS.spark}Describe with AI</button>
            </div>
          </div>
        </div>
        {problem && <p className="frow soft text-sm" role="alert">{problem}</p>}
      </main>

      <div className="reviewbar">
        <p className="sub text-sm">{flagged === 0 ? 'Every page is reviewed.' : `${flagged} ${flagged === 1 ? 'page still says' : 'pages still say'} Check this. You can mark it reviewed anyway.`}</p>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void finish()}>{busy ? 'Saving…' : doc.reviewed ? 'Mark reviewed again' : 'Mark reviewed'}</button>
      </div>

      <dialog ref={del} aria-labelledby="del-t">
        <h2 id="del-t">Delete this lecture?</h2>
        <p className="sub mt-1.5">The PDF and its text are removed and the space comes back. Your quiz progress stays.</p>
        {delProblem && <p className="frow soft text-sm" role="alert">{delProblem}</p>}
        <div className="mt-4 flex flex-col gap-4">
          <button type="button" className="btn primary" onClick={() => del.current?.close()}>Keep it</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void remove()}>{busy ? 'Deleting…' : 'Delete lecture'}</button>
        </div>
      </dialog>
    </div>
  );
}
