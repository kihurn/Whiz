'use client';

import type { ReactNode, Ref } from 'react';

// A small bottom sheet on a native dialog: showModal() gives the focus trap, Escape and the inert page.
// A tap on the dimmed area closes it. Content sits in an inner box so only the backdrop is the dialog itself.
export function Sheet({ dialogRef, label, children }: { dialogRef: Ref<HTMLDialogElement>; label: string; children: ReactNode }) {
  return (
    <dialog ref={dialogRef} className="addsheet" aria-label={label} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div className="grab" aria-hidden="true" />
      <div className="sbox">{children}</div>
    </dialog>
  );
}

export const NEXT_STEP = 'Coming in the next step';
