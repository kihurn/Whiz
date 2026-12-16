'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { deleteLecture } from '@/app/(app)/notes/actions';
import type { SourceRow } from '@/lib/notes-db';
import type { NotesJob } from '@/lib/notes-gen';
import { ADD_EVENT, READ_EVENT } from '@/lib/notes-events';
import { MB, STORAGE_FULL, type storageMeter } from '@/lib/notes-rules';
import { docStatus } from '@/lib/notes-view';
import { GenerateNotes } from './generate-notes';
import { ICONS } from './notes-icons';
import { RescanButton } from './rescan-button';

const mb = (bytes: number) => `${Math.max(0.1, Math.round(bytes / MB * 10) / 10)} MB`;

export function SourceList({ subjectId, sources, meter, jobs, questionJobs }: { subjectId: string; sources: SourceRow[]; meter: ReturnType<typeof storageMeter>; jobs: NotesJob[] | null; questionJobs: NotesJob[] | null }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<SourceRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const full = meter.state === 'full';
  const left = Math.max(0, Math.round((meter.cap - meter.used) / MB));

  const remove = async () => {
    if (!target || busy) return;
    setBusy(true);
    setProblem('');
    try {
      const r = await deleteLecture(target.id);
      if (!r.ok) return setProblem(r.message);
      dialog.current?.close();
      router.refresh();
    } catch {
      setProblem('We could not delete it. Nothing was lost, so try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="card px-4 py-3">
        <div className="meta">
          <h2 className="text-[1.1rem]">Storage</h2>
          <span className="sub text-sm">{Math.round(meter.used / MB)} MB of {Math.round(meter.cap / MB)} MB used</span>
        </div>
        <div className={`pbar mt-2${meter.state === 'almost' || full ? ' warn' : ''}`} role="progressbar" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={meter.percent}><i style={{ width: `${meter.percent}%` }} /></div>
        <p className={`mt-2 text-sm${meter.state === 'normal' || meter.state === 'empty' ? ' sub' : ''}`}>
          {full ? <><b>Full.</b> {STORAGE_FULL}</> : meter.state === 'almost' ? <><b>Almost full.</b> {left} MB left. {STORAGE_FULL}</> : `${left} MB left`}
        </p>
      </div>
      <button type="button" className="btn primary flex items-center justify-center gap-2" disabled={full} onClick={() => window.dispatchEvent(new CustomEvent(ADD_EVENT, { detail: { subjectId } }))}>
        {ICONS.up}Add lecture
      </button>
      {full && <p className="sub text-center text-sm">There is no room for another PDF right now.</p>}
      {sources.length === 0 ? (
        <p className="sub text-center text-sm">No lectures yet. Save PowerPoint slides as PDF first.</p>
      ) : (
        <section aria-labelledby="lectures-h">
          <h2 id="lectures-h" className="mt-1.5 mb-3">Lectures</h2>
          <ul className="flex flex-col gap-4">
            {sources.map(s => {
              const status = docStatus(s);
              return (
                <li key={s.id} className="lec">
                  <span className="doc">{ICONS.doc}</span>
                  <span className="body">
                    <b>{s.title}</b>
                    <span className="file">{s.pages} {s.pages === 1 ? 'page' : 'pages'} · {mb(s.bytes)}</span>
                    <span className="state">
                      {status === 'reviewed' && <span className="chip ok">{ICONS.check}Text reviewed</span>}
                      {s.ready && <><span className="chip ok">{ICONS.check}Notes approved</span><Link className="link" href={`/notes/${subjectId}/${s.id}/draft`}>Edit notes</Link></>}
                      {status === 'review' && <><span className="chip check">{ICONS.look}Needs review</span>{s.flagged > 0 && <span className="sub text-sm">{s.flagged} {s.flagged === 1 ? 'page' : 'pages'} to check</span>}</>}
                      {status === 'unread' && <><span className="chip check">{ICONS.look}Not fully read yet</span><span className="sub text-sm">{s.saved} of {s.pages} pages read</span></>}
                    </span>
                    <span className="acts">
                      {status === 'unread' && (
                        <button type="button" className="btn small primary" onClick={() => window.dispatchEvent(new CustomEvent(READ_EVENT, { detail: { id: s.id, title: s.title } }))}>Read it now</button>
                      )}
                      {status !== 'unread' && (
                        <Link className={`btn small${status === 'review' ? ' primary' : ''}`} href={`/notes/${subjectId}/${s.id}/review`}>{status === 'review' ? 'Review text' : 'Fix text'}</Link>
                      )}
                      {status === 'unread' && s.saved > 0 && <Link className="btn small" href={`/notes/${subjectId}/${s.id}/review`}>Review text</Link>}
                      {status !== 'unread' && <RescanButton documentId={s.id} />}
                      <button type="button" className="btn small" aria-label={`Delete ${s.title}`} onClick={() => { setTarget(s); setProblem(''); dialog.current?.showModal(); }}>Delete</button>
                    </span>
                    {status === 'reviewed' && jobs && <GenerateNotes documentId={s.id} draftHref={`/notes/${subjectId}/${s.id}/draft`} job={jobs.find(j => j.documentId === s.id)} />}
                    {s.ready && questionJobs && <GenerateNotes kind="questions" documentId={s.id} draftHref={`/notes/${subjectId}/${s.id}/questions`} job={questionJobs.find(j => j.documentId === s.id)} />}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <dialog ref={dialog} aria-labelledby="del-t" onClose={() => setTarget(null)}>
        <h2 id="del-t">Delete this lecture?</h2>
        <p className="sub mt-1.5">{target ? `“${target.title}”: ` : ''}the PDF and its text are removed and the space comes back. Your quiz progress stays.</p>
        {problem && <p className="frow soft text-sm" role="alert">{problem}</p>}
        <div className="mt-4 flex flex-col gap-4">
          <button type="button" className="btn primary" onClick={() => dialog.current?.close()}>Keep it</button>
          <button type="button" className="btn" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete lecture'}</button>
        </div>
      </dialog>
    </>
  );
}
