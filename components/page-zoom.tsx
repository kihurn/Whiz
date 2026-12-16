'use client';

import { useRef, useState } from 'react';
import { ICONS } from './notes-icons';
import { PageImage } from './page-image';

// A page picture that opens large in a native dialog (focus trap, Escape and a locked background come with it).
export function PageZoom({ documentId, pageNo, hint = 'Tap to zoom' }: { documentId: string; pageNo: number; hint?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="page" aria-haspopup="dialog" aria-label={`Enlarge page ${pageNo}`} onClick={() => { setOpen(true); dialog.current?.showModal(); }}>
        <PageImage documentId={documentId} pageNo={pageNo} label={`Page ${pageNo}`} />
        <span className="hint">{ICONS.zoom}{hint}</span>
      </button>
      <dialog ref={dialog} className="zoom" aria-label={`Page ${pageNo}, enlarged`} onClose={() => setOpen(false)}
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        {open && <PageImage documentId={documentId} pageNo={pageNo} label={`Page ${pageNo}, enlarged`} maxPx={1800} eager />}
        <p className="sub text-sm mt-2">Pinch to zoom in more</p>
        <button type="button" className="btn" onClick={() => dialog.current?.close()}>Close</button>
      </dialog>
    </>
  );
}
