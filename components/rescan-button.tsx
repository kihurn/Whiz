'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { rescanLecture } from './lecture-reader';

// Owner only (the server checks too): reads the PDF again for links and page kinds. Saved text and edits stay as they are.
export function RescanButton({ documentId, className = 'btn small' }: { documentId: string; className?: string }) {
  const router = useRouter();
  const [state, setState] = useState<{ busy: boolean; text: string }>({ busy: false, text: '' });
  const run = async () => {
    if (state.busy) return;
    setState({ busy: true, text: 'Scanning page 1…' });
    try {
      await rescanLecture(documentId, (n, total) => setState({ busy: true, text: `Scanning page ${n} of ${total}` }));
      setState({ busy: false, text: 'Done. Your text and edits are unchanged.' });
      router.refresh();
    } catch {
      setState({ busy: false, text: 'Scanning stopped. Nothing was changed, so try again.' });
    }
  };
  return (
    <span className="flex flex-col items-start gap-1">
      <button type="button" className={className} disabled={state.busy} onClick={() => void run()}>Re-scan links and page kinds</button>
      {state.text && <span className="sub text-sm" role="status">{state.text}</span>}
    </span>
  );
}
