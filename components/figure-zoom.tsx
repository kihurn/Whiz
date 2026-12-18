'use client';

import { useEffect, useRef, useState } from 'react';
import type { Box } from '@/lib/figures';
import { ICONS } from './notes-icons';
import { PageImage } from './page-image';

// A cropped slide diagram or full visual slide card that enlarges cleanly in a modal dialog.
export function FigureZoom({
  documentId,
  pageNo,
  crop,
  caption,
}: Readonly<{
  documentId: string;
  pageNo: number;
  crop?: Box;
  caption?: string;
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [showFullSlide, setShowFullSlide] = useState(false);
  const label = caption || `Slide ${pageNo} figure`;
  const pg = `pg${String(pageNo).padStart(2, '0')}`;

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const onBackdropClick = (e: MouseEvent) => {
      if (e.target === el) el.close();
    };
    el.addEventListener('click', onBackdropClick);
    return () => el.removeEventListener('click', onBackdropClick);
  }, []);

  return (
    <figure className="notes-fig">
      <button
        type="button"
        className="figbtn"
        aria-haspopup="dialog"
        aria-label={`Enlarge ${label} (${pg})`}
        onClick={() => {
          setShowFullSlide(false);
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <PageImage documentId={documentId} pageNo={pageNo} crop={crop} label={label} />
        <span className="hint">{ICONS.zoom}{pg}</span>
      </button>
      {caption && <figcaption className="notes-cap">{caption}</figcaption>}
      <dialog
        ref={dialog}
        className="zoom"
        aria-label={`${label} (${pg})`}
        onClose={() => setOpen(false)}
      >
        {open && (
          <PageImage
            documentId={documentId}
            pageNo={pageNo}
            crop={showFullSlide ? undefined : crop}
            label={`${label}, enlarged`}
            maxPx={1800}
            eager
          />
        )}
        {caption && <p className="mt-2 text-sm font-semibold text-(--ink-primary)">{caption}</p>}
        <p className="sub mt-1 text-xs">Slide {pageNo} · Pinch to zoom in more</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {crop && (
            <button
              type="button"
              className="btn small"
              onClick={() => setShowFullSlide(v => !v)}
            >
              {showFullSlide ? 'Diagram crop' : `Full slide (${pg})`}
            </button>
          )}
          <button type="button" className="btn small primary" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
      </dialog>
    </figure>
  );
}
