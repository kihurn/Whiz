'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { deleteLecture } from '@/app/(app)/notes/actions';
import type { Status } from '@/lib/lecture-status';
import { MB, STORAGE_FULL, type storageMeter } from '@/lib/notes-rules';
import { JobButton } from './job-button';
import { ICONS } from './notes-icons';

export type Lecture = { id: string; title: string; status: Status };

export function SourceList({ subjectId, sources, meter }: { subjectId: string; sources: Lecture[]; meter: ReturnType<typeof storageMeter> }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<Lecture | null>(null);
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
      {sources.length === 0 ? (
        <p className="sub text-center text-sm">No lectures yet. Save PowerPoint slides as PDF, then tap the green + below.</p>
      ) : (
        <section aria-labelledby="lectures-h">
          <h2 id="lectures-h" className="mt-1.5 mb-3">Lectures</h2>
          <ul className="flex flex-col gap-4">
            {sources.map(s => (
              <li key={s.id} className="lec items-center !pr-2">
                <span className="body">
                  <Link className="rowlink" href={`/notes/${subjectId}/${s.id}`}>
                    <span className="doc">{ICONS.doc}</span>
                    <span className="body"><b>{s.title}</b><span className="file" role="status">{s.status.text}</span></span>
                  </Link>
                  {s.status.action && <span className="acts"><JobButton {...s.status.action} /></span>}
                </span>
                <button type="button" className="iconbtn" aria-label={`Delete ${s.title}`} onClick={() => { setTarget(s); setProblem(''); dialog.current?.showModal(); }}>{ICONS.trash}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <dialog ref={dialog} aria-labelledby="del-t" onClose={() => setTarget(null)}>
        <h2 id="del-t">Delete this lecture?</h2>
        <p className="sub mt-1.5">{target ? `“${target.title}”: ` : ''}the PDF, its notes and its unanswered questions are removed and the space comes back. Your quiz progress stays.</p>
        {problem && <p className="frow soft text-sm" role="alert">{problem}</p>}
        <div className="mt-4 flex flex-col gap-4">
          <button type="button" className="btn primary" onClick={() => dialog.current?.close()}>Keep it</button>
          <button type="button" className="btn" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete lecture'}</button>
        </div>
      </dialog>
    </>
  );
}
