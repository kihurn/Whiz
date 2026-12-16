'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { addDrawnFigure, changeFigure } from '@/app/(app)/notes/actions';
import type { Box } from '@/lib/figures';
import type { Figure } from '@/lib/figures-db';
import { findFigures } from './lecture-reader';
import { ICONS } from './notes-icons';
import { PageImage } from './page-image';

const SAFE = 'We could not save that. Nothing was lost, so try again.';

// Owner only (the server checks too): one picture with its caption, removed or kept.
export function FigureItem({ documentId, figure }: { documentId: string; figure: Figure }) {
  const router = useRouter();
  const [caption, setCaption] = useState(figure.caption);
  const [saved, setSaved] = useState(figure.caption);
  const [problem, setProblem] = useState('');
  const change = async (next: { caption?: string; kept?: boolean }) => {
    setProblem('');
    const r = await changeFigure(figure.id, next).catch(() => null);
    if (!r?.ok) return setProblem(r?.message ?? SAFE);
    if (next.caption !== undefined) setSaved(next.caption);
    router.refresh();
  };
  return (
    <div className={`fig${figure.kept ? '' : ' off'}`}>
      <PageImage documentId={documentId} pageNo={figure.pageNo} crop={figure} label={caption || `Picture from page ${figure.pageNo}`} maxPx={700} />
      <input className="ta !min-h-0" aria-label={`Caption for a picture on page ${figure.pageNo}`} placeholder="Caption (optional)" maxLength={200} value={caption}
        onChange={e => setCaption(e.target.value)} onBlur={() => { if (caption !== saved) void change({ caption }); }} />
      <div className="meta">
        <span className="sub text-sm">p. {figure.pageNo}{figure.kept ? ' · In the notes' : ' · Not in the notes'}</span>
        <button type="button" className="btn small" onClick={() => void change({ kept: !figure.kept })}>{figure.kept ? 'Remove' : 'Use in notes'}</button>
      </div>
      {problem && <p className="frow soft text-sm" role="alert">{problem}</p>}
    </div>
  );
}

export function FindFigures({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const find = async () => {
    setBusy(true);
    try {
      const added = await findFigures(documentId, (page, total) => setNote(`Looking at page ${page} of ${total}…`));
      setNote(added === 0 ? 'No new pictures found.' : `${added} ${added === 1 ? 'picture' : 'pictures'} found. Choose the ones that matter.`);
      router.refresh();
    } catch {
      setNote('We could not look through the pages. Nothing was lost, so try again.');
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-col items-start gap-1">
      <button type="button" className="btn small" disabled={busy} onClick={() => void find()}>{busy ? 'Looking…' : 'Find pictures in this lecture'}</button>
      {note && <span className="sub text-sm" role="status">{note}</span>}
    </div>
  );
}

const between = (a: { x: number; y: number }, b: { x: number; y: number }): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
const percent = (n: number) => `${n * 100}%`;

// The pictures of one page in Review, with a drag-a-box way to mark one the search missed (mouse, pen or finger).
export function PageFigures({ documentId, pageNo, figures }: { documentId: string; pageNo: number; figures: Figure[] }) {
  const router = useRouter();
  const [drawing, setDrawing] = useState(false);
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const hold = (n: number) => Math.min(1, Math.max(0, n));
    return { x: hold((e.clientX - r.left) / r.width), y: hold((e.clientY - r.top) / r.height) };
  };
  const save = async (next: Box) => {
    setBusy(true);
    setProblem('');
    const r = await addDrawnFigure(documentId, pageNo, next).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setProblem(r?.message ?? SAFE);
    setDrawing(false);
    setBox(null);
    router.refresh();
  };

  return (
    <div className="card flex flex-col gap-3 px-4 py-3">
      <h3 className="font-[family-name:var(--font-display)] font-extrabold">Pictures on this page</h3>
      {figures.map(f => <FigureItem key={f.id} documentId={documentId} figure={f} />)}
      {figures.length === 0 && <p className="sub text-sm">None marked yet.</p>}
      {drawing ? (
        <>
          <p className="sub text-sm">Drag a box around the picture.</p>
          <div className="draw" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setFrom(point(e)); setBox(null); }}
            onPointerMove={e => { if (from) setBox(between(from, point(e))); }} onPointerUp={() => setFrom(null)} onPointerCancel={() => setFrom(null)}>
            <PageImage documentId={documentId} pageNo={pageNo} label={`Page ${pageNo}, drag to mark a picture`} eager />
            {box && <i style={{ left: percent(box.x), top: percent(box.y), width: percent(box.w), height: percent(box.h) }} />}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn small primary" disabled={busy || !box} onClick={() => box && void save(box)}>Save box</button>
            <button type="button" className="btn small" disabled={busy} onClick={() => void save({ x: 0, y: 0, w: 1, h: 1 })}>Use whole page</button>
            <button type="button" className="btn small" onClick={() => { setDrawing(false); setBox(null); }}>Cancel</button>
          </div>
        </>
      ) : (
        <button type="button" className="btn small self-start" onClick={() => setDrawing(true)}>{ICONS.zoom}Mark a picture</button>
      )}
      <FindFigures documentId={documentId} />
      {problem && <p className="frow soft text-sm" role="alert">{problem}</p>}
    </div>
  );
}
