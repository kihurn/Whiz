'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { sourcePage } from '@/app/(app)/notes/actions';
import { readSource, type QuestionSource } from '@/lib/notes-view';
import { ICONS } from './notes-icons';
import { PageZoom } from './page-zoom';
import { SectionBody } from './section-body';

type Found = NonNullable<Awaited<ReturnType<typeof sourcePage>>>;
type State = { phase: 'idle' | 'loading' | 'none' | 'error' } | { phase: 'ready'; page: Found };

// "Review this section" under a quiz explanation, and the sheet it opens. Shown only when the question has a source;
// without one it renders nothing.
export function SourceLink({ source }: { source?: QuestionSource | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State>({ phase: 'idle' });
  const valid = readSource(source);
  if (!valid) return null;

  const open = async () => {
    dialog.current?.showModal();
    if (state.phase === 'ready') return;
    setState({ phase: 'loading' });
    try {
      const page = await sourcePage(valid.sectionId, valid.pageNumber);
      setState(page ? { phase: 'ready', page } : { phase: 'none' });
    } catch {
      setState({ phase: 'error' });
    }
  };

  return (
    <>
      <button type="button" className="link srclink" aria-haspopup="dialog" onClick={() => void open()}>
        {ICONS.doc}<span>Review this section <span aria-hidden="true">·</span> <span className="whitespace-nowrap">p. {valid.pageNumber}</span></span>
      </button>
      <dialog ref={dialog} className="source" aria-label="Your notes for this question" onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div className="grab" aria-hidden="true" />
        <div className="sbody">
          {state.phase === 'loading' && <p className="sub text-sm" role="status">Opening your notes…</p>}
          {(state.phase === 'none' || state.phase === 'error') && (
            <div className="notice mt-2" role="status">
              {ICONS.look}
              <div><b>{state.phase === 'none' ? 'This part of the notes is gone' : 'We couldn’t open your notes'}</b>
                {state.phase === 'none' ? 'Your question is safe. Go back to it.' : 'Your quiz is safe. Check your connection and try again.'}</div>
            </div>
          )}
          {state.phase === 'ready' && (
            <>
              <p className="sub mt-1.5 text-sm">From your notes · {state.page.title}</p>
              <div className="ghead mt-3 flex-wrap"><span className="ptag">p. {valid.pageNumber}</span>{state.page.section.checkReason && <span className="chip check">check this against the slide</span>}<h2>{state.page.section.heading}</h2></div>
              {state.page.hasPdf && <div className="mb-2.5"><PageZoom documentId={state.page.documentId} pageNo={valid.pageNumber} /></div>}
              <SectionBody section={state.page.section} />
            </>
          )}
        </div>
        <div className="sfoot">
          {state.phase === 'ready'
            ? <Link className="btn" href={`/notes/${state.page.subjectId}/${state.page.documentId}#s-${valid.sectionId}`}>Open in full notes</Link>
            : <button type="button" className="btn" disabled>Open in full notes</button>}
          <button type="button" className="btn primary" onClick={() => dialog.current?.close()}>Back to quiz</button>
        </div>
      </dialog>
    </>
  );
}
