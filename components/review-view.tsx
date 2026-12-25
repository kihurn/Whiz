'use client';

import { useEffect, useRef, useState } from 'react';
import { saveEditedPage } from '@/app/(app)/notes/actions';
import type { PageKind } from '@/lib/note-quality';
import { isFlagged } from '@/lib/notes-read';
import type { PageLink } from '@/lib/page-links';
import { CHIP_WORD, NEEDS_LOOK, THUMB_WORD, chipKind, generatorText, type ChipKind } from '@/lib/notes-view';
import type { Figure } from '@/lib/figures-db';
import { BackLink } from './back-link';
import { PageFigures } from './figures';
import { ICONS } from './notes-icons';
import { PageImage } from './page-image';
import { PageZoom } from './page-zoom';
import { VideoLinks } from './video-links';

type Row = { pageNo: number; text: string; source: 'layer' | 'ocr' | 'ai' | 'edited'; quality: number; kind: PageKind; links: PageLink[]; why: string };
type Doc = { id: string; title: string; pages: number; subjectId: string };
type Saving = 'saved' | 'dirty' | 'saving' | 'error';

const SAVE_AFTER_MS = 800;
const chipClass = (k: ChipKind) => (NEEDS_LOOK.includes(k) ? 'chip check' : k === 'video' ? 'chip' : 'chip ok');

export function ReviewView({ doc, rows, figures, start }: { doc: Doc; rows: Row[]; figures: Figure[]; start: number }) {
  const [at, setAt] = useState(start - 1);
  const [text, setText] = useState(() => rows.map(r => r.text));
  const [source, setSource] = useState(() => rows.map(r => r.source));
  const [saving, setSaving] = useState<Saving>('saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dirty = useRef<number | null>(null); // the page index with unsaved typing
  const latest = useRef(text);

  const kinds = rows.map((r, i) => chipKind(source[i], r.quality, r.kind));
  // The same count the Notes page and Manage sources show.
  const flagged = rows.filter((r, i) => (source[i] === 'layer' || source[i] === 'ocr') && isFlagged(r.quality)).length;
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
  const strip = useRef<HTMLDivElement>(null);
  const drag = useRef({ x: 0, left: 0, on: false, moved: false });
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Keep the current page in view, scrolling the strip only (not the page).
  useEffect(() => {
    const box = strip.current;
    const cur = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (box && cur) box.scrollTo({ left: cur.offsetLeft - (box.clientWidth - cur.offsetWidth) / 2, behavior: still() ? 'auto' : 'smooth' });
  }, [at]);
  // The wheel scrolls the strip sideways. React's onWheel is passive, so this one is added by hand.
  useEffect(() => {
    const box = strip.current!;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) >= Math.abs(e.deltaY) || box.scrollWidth <= box.clientWidth) return;
      e.preventDefault();
      box.scrollLeft += e.deltaY;
    };
    box.addEventListener('wheel', wheel, { passive: false });
    return () => box.removeEventListener('wheel', wheel);
  }, []);
  const nudge = (dir: 1 | -1) => strip.current!.scrollBy({ left: dir * strip.current!.clientWidth * 0.8, behavior: still() ? 'auto' : 'smooth' });
  // Mouse drag; touch scrolls natively. A drag never counts as a click on a thumbnail.
  const down = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.current = { x: e.clientX, left: strip.current!.scrollLeft, on: true, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d.on) return;
    if (!d.moved && Math.abs(e.clientX - d.x) > 4) { d.moved = true; strip.current!.setPointerCapture(e.pointerId); strip.current!.classList.add('dragging'); }
    if (d.moved) strip.current!.scrollLeft = d.left - (e.clientX - d.x);
  };
  const up = () => { drag.current.on = false; strip.current!.classList.remove('dragging'); };
  const arrows = (e: React.KeyboardEvent) => {
    const to = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!to) return;
    const all = [...strip.current!.querySelectorAll<HTMLElement>('.thumb')];
    all[all.indexOf(document.activeElement as HTMLElement) + to]?.focus();
    e.preventDefault();
  };
  const go = async (i: number) => { if (await flush()) setAt(i); }; // a failed save keeps its page, or the next typing would replace it

  return (
    <div className="wide">
      <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
        <div className="flex items-center gap-2.5">
          <BackLink href={`/notes/${doc.subjectId}/${doc.id}`} label="Back to the notes" />
          <p className="sub min-w-0 flex-1 truncate font-(family-name:--font-display) text-[1.05rem] leading-[1.15] font-bold">{doc.title}</p>
        </div>
        <div>
          <h1>Check pages</h1>
          <p className="sub text-sm" role="status">{flagged === 0 ? `All ${doc.pages} pages look fine.` : `${flagged} of ${doc.pages} ${flagged === 1 ? 'page needs' : 'pages need'} a look.`}</p>
        </div>

        <div className="stripwrap">
          <button type="button" className="snav prev" aria-label="Earlier pages" onClick={() => nudge(-1)}>&lsaquo;</button>
          <div ref={strip} className="strip" role="group" aria-label="Pages" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={arrows}
            onClickCapture={e => { if (drag.current.moved) { e.preventDefault(); e.stopPropagation(); drag.current.moved = false; } }}>
            {rows.map((r, i) => (
              <button key={r.pageNo} type="button" className="thumb" aria-current={i === at ? 'true' : undefined} aria-label={`Page ${r.pageNo}, ${THUMB_WORD[kinds[i]]}`} onClick={() => void go(i)}>
                <PageImage documentId={doc.id} pageNo={r.pageNo} label="" maxPx={140} />
                <span className="block">{r.pageNo}</span>
                <span className={`q ${NEEDS_LOOK.includes(kinds[i]) ? 'check' : 'ok'}`}>{THUMB_WORD[kinds[i]]}</span>
              </button>
            ))}
          </div>
          <button type="button" className="snav next" aria-label="Later pages" onClick={() => nudge(1)}>&rsaquo;</button>
        </div>

        <div className="pair">
          <PageZoom documentId={doc.id} pageNo={at + 1} hint="Tap to enlarge" />
          <div className="flex flex-col gap-3">
            <div className="meta"><h2 className="text-[1.1rem]">Page {at + 1} text</h2><span className={chipClass(kind)}>{NEEDS_LOOK.includes(kind) ? ICONS.look : ICONS.check}{CHIP_WORD[kind]}</span></div>
            {(kind === 'check' || kind === 'little') && <p className="text-sm" style={{ color: '#7A4E07' }}><b>Why:</b> {rows[at].why}</p>}
            {rows[at].kind === 'picture' && generatorText(rows[at]) === null && <p className="text-sm" style={{ color: '#7A4E07' }}>{source[at] === 'edited' ? 'Your note is used for this picture slide.' : 'Nothing could be read from this picture slide, so it is not used for questions. Write a note below if it matters.'}</p>}
            <VideoLinks links={rows[at].links} />
            <textarea className={`ta${NEEDS_LOOK.includes(kind) ? ' check' : ''}`} aria-label={rows[at].kind === 'picture' ? `Note for picture slide ${at + 1}` : `Text of page ${at + 1}`} placeholder={rows[at].kind === 'picture' ? 'What does this slide show or teach?' : undefined} value={text[at]} onChange={e => edit(e.target.value)} onBlur={() => void flush()} />
            <div className="meta">
              <span className="saved" role="status">
                {saving === 'saved' && <>{ICONS.check}Saved</>}
                {saving === 'dirty' && <span className="sub">Typing…</span>}
                {saving === 'saving' && <span className="sub">Saving…</span>}
                {saving === 'error' && <span style={{ color: '#7A4E07' }}>Not saved yet. Your text is still here.</span>}
              </span>
            </div>
            <PageFigures key={at} documentId={doc.id} pageNo={at + 1} figures={figures.filter(f => f.pageNo === at + 1)} />
          </div>
        </div>
      </main>
    </div>
  );
}
