'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { JOBS_EVENT } from '@/lib/notes-events';

// Only shown when a job needs a person (lib/lecture-status.ts). The route checks the owner.
export function JobButton({ jobId, label }: { jobId: string; label: 'Resume' | 'Retry' }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const go = async () => {
    setBusy(true);
    setProblem('');
    const r = await fetch(`/api/jobs/${jobId}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"resume"}' }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setProblem('We could not start it just now. Try again.');
    window.dispatchEvent(new Event(JOBS_EVENT));
    router.refresh();
  };
  return (
    <span className="flex flex-col items-start gap-1">
      <button type="button" className="btn small" disabled={busy} onClick={() => void go()}>{label}</button>
      {problem && <span className="sub text-sm" role="alert">{problem}</span>}
    </span>
  );
}
