'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { sourcePage } from '@/app/(app)/notes/actions';
import { readSource, type QuestionSource } from '@/lib/notes-view';
import { ICONS } from './notes-icons';
import { PageZoom } from './page-zoom';

type Found = NonNullable<Awaited<ReturnType<typeof sourcePage>>>;
type State = { phase: 'idle' | 'loading' | 'none' | 'error' } | { phase: 'ready'; page: Found };

// "Review this section" under a quiz explanation, and the sheet it opens. Shown only when the question has a source;
// without one it renders nothing. Nothing fills `source` yet: no question column holds it.
export function SourceLink({ chapterId, source }: { chapterId: string; source?: QuestionSource | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State>({ phase: 'idle' });
  const valid = readSource(source);
  if (!valid) return null;

  const open = async () => {
    dialog.current?.showModal();
    if (state.phase === 'ready') return;
    setState({ phase: 'loading' });
    try {
      const page = await sourcePage(chapterId, valid.pageNumber);
      setState(page ? { phase: 'ready', page } : { phase: 'none' });
    } catch {
      setState({ phase: 'error' });
    }
  };

  return (
    <>
      <button type="button" className="link srclink" aria-haspopup="dialog" onClick={() => void open()}>{ICONS.doc}Review this section · p. {valid.pageNumber}</button>
      <dialog ref={dialog} className="source" aria-label="Your notes for this question" onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div className="grab" aria-hidden="true" />
        <div className="sbody">
          {state.phase === 'loading' && <p className="sub text-sm" role="status">Opening your notes…</p>}
          {(state.phase === 'none' || state.phase === 'error') && (
            <div className="notice mt-2" role="status">
              {ICONS.look}
              <div><b>{state.phase === 'none' ? 'These notes aren’t ready yet' : 'We couldn’t open your notes'}</b>
                {state.phase === 'none' ? 'Your question is safe. Go back to it.' : 'Your quiz is safe. Check your connection and try again.'}</div>
            </div>
          )}
          {state.phase === 'ready' && (
            <>
              <p className="sub mt-1.5 text-sm">From your notes · {state.page.title}</p>
              <div className="ghead mt-3"><span className="ptag">p. {valid.pageNumber}</span></div>
              <div className="mb-2.5"><PageZoom documentId={state.page.documentId} pageNo={valid.pageNumber} /></div>
              <div className="card ptext">{state.page.text || <span className="sub">This page has no text.</span>}</div>
            </>
          )}
        </div>
        <div className="sfoot">
          {state.phase === 'ready'
            ? <Link className="btn" href={`/notes/${state.page.subjectId}/${state.page.documentId}?page=${valid.pageNumber}`}>Open in full notes</Link>
            : <button type="button" className="btn" disabled>Open in full notes</button>}
          <button type="button" className="btn primary" onClick={() => dialog.current?.close()}>Back to quiz</button>
        </div>
      </dialog>
    </>
  );
}
