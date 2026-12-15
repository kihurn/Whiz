'use client';

import { useId, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import { skipAhead } from './actions';

// useFormStatus only sees the form from inside it.
function SkipButton() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn primary" disabled={pending}>Skip ahead</button>;
}

export function LockedStage({ chapterId, children }: { chapterId: string; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  return (
    <>
      <button type="button" className="stage" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        {children}
      </button>
      <dialog ref={dialog} aria-labelledby={title}>
        <h2 id={title}>Skip ahead to this stage?</h2>
        <p className="sub mt-1.5 mb-5">You can come back to the earlier ones any time.</p>
        <form action={skipAhead}>
          <input type="hidden" name="chapter" value={chapterId} />
          <SkipButton />
        </form>
        <form method="dialog" className="mt-4">
          <button type="submit" className="btn">Not yet</button>
        </form>
      </dialog>
    </>
  );
}
