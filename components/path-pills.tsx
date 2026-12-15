'use client';

import { useRef } from 'react';
import { NEXT_STEP, Sheet } from './sheet';

const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

// Notes and Sources sit in the path header. Both show the same notice until their screens exist.
export function PathPills() {
  const notice = useRef<HTMLDialogElement>(null);
  const open = () => notice.current?.showModal();
  return (
    <>
      <div className="flex gap-2.5">
        <button type="button" className="tpill" aria-haspopup="dialog" onClick={open}>
          <svg viewBox="0 0 20 20" aria-hidden="true" {...ICON}><path d="M5 2.5h6.5L15.5 6.5V17.5H5zM7.5 10h5M7.5 13h5" /></svg>Notes
        </button>
        <button type="button" className="tpill" aria-haspopup="dialog" onClick={open}>
          <svg viewBox="0 0 20 20" aria-hidden="true" {...ICON}><path d="M10 14V4.5M6 8.2l4-4 4 4M4.5 16h11" /></svg>Sources
        </button>
      </div>
      <Sheet dialogRef={notice} label={NEXT_STEP}>
        <h2>{NEXT_STEP}</h2>
        <p className="sub text-sm">Lecture notes and your sources arrive in the next step. Your path and progress are not affected.</p>
        <button type="button" className="btn primary mt-4" onClick={() => notice.current?.close()}>Got it</button>
      </Sheet>
    </>
  );
}
