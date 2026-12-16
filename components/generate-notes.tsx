'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { startNotes, startQuestions } from '@/app/(app)/notes/actions';
import type { NotesJob } from '@/lib/notes-gen';

const POLL_MS = 4000;
const PAUSED: Record<string, string> = {
  approval_needed: 'The model server still has to approve this app.',
  gpu_busy: 'The PC is busy with another job.',
  queue_busy: 'The model server has a queue right now.',
  rate_limited: 'The model server asked us to wait a little.',
  engine_offline: 'The model is offline. The PC may be off.',
  unreachable: 'The model server cannot be reached. The PC may be off.',
  auth: 'The model server did not accept the key.',
  disabled: 'The writer is turned off.',
};
const COPY = {
  notes: { start: startNotes, button: 'Generate notes', writing: 'Writing draft notes', bar: 'Writing notes', check: 'Check the draft notes', stopped: 'The notes', show: 'Show notes progress' },
  questions: { start: startQuestions, button: 'Generate questions', writing: 'Writing draft questions', bar: 'Writing questions', check: 'Check the draft questions', stopped: 'The questions', show: 'Show question progress' },
};

type State = Omit<NotesJob, 'documentId'>;
const open = (job: State | undefined) => !!job && ['queued', 'running', 'paused'].includes(job.status);

// Owner only (the server checks too). While this is on screen it drives the job: one run request at a time.
export function GenerateNotes({ documentId, draftHref, job: first, kind = 'notes' }: { documentId: string; draftHref: string; job?: NotesJob; kind?: keyof typeof COPY }) {
  const copy = COPY[kind];
  const [job, setJob] = useState<State | undefined>(first);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false); // only the progress line: the job keeps running while this is mounted
  const running = useRef(false);
  const id = job?.id;
  const live = open(job);

  useEffect(() => {
    if (!id || !live) return;
    let stop = false;
    const tick = async () => {
      const r = await fetch(`/api/jobs/${id}`).catch(() => null);
      if (stop || !r?.ok) return;
      const next = (await r.json()) as State;
      setJob(next);
      const due = next.status === 'paused' && !!next.retryAfter && Date.parse(next.retryAfter) <= Date.now();
      if (running.current || !(due || next.status === 'queued' || next.status === 'running')) return;
      running.current = true;
      void fetch('/api/jobs/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jobId: id }) })
        .catch(() => null).finally(() => { running.current = false; });
    };
    void tick();
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => { stop = true; clearInterval(timer); };
  }, [id, live]);

  const start = async () => {
    setBusy(true);
    setProblem('');
    const r = await copy.start(documentId).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setProblem(r?.message ?? 'We could not start that. Nothing was lost, so try again.');
    setJob({ id: r.jobId, status: 'queued', total: r.total, done: 0, pauseReason: null, retryAfter: null });
  };

  const resume = async () => {
    setProblem('');
    const r = await fetch(`/api/jobs/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"resume"}' }).catch(() => null);
    if (!r?.ok) return setProblem('We could not resume just now. Try again.');
    setJob(j => j && { ...j, status: 'queued', pauseReason: null, retryAfter: null });
  };

  return (
    <span className="mt-2 flex flex-col items-start gap-1">
      {!live && <button type="button" className="btn small" disabled={busy} onClick={() => void start()}>{busy ? 'Starting…' : job?.status === 'done' ? `${copy.button} again` : copy.button}</button>}
      {job && live && hidden && <button type="button" className="link" onClick={() => setHidden(false)}>{copy.show}</button>}
      {job && live && !hidden && (
        <>
          <span className="pbar w-full" role="progressbar" aria-label={copy.bar} aria-valuemin={0} aria-valuemax={job.total} aria-valuenow={job.done}><i style={{ width: `${(job.done / Math.max(1, job.total)) * 100}%` }} /></span>
          <span className="sub text-sm" role="status">
            {job.status === 'paused' ? `Paused at ${job.done} of ${job.total}. ${PAUSED[job.pauseReason ?? ''] ?? 'Press Resume to continue.'}` : `${copy.writing}: ${job.done} of ${job.total} parts done. Keep this page open.`}
          </span>
          {job.status === 'paused' && <button type="button" className="btn small" onClick={() => void resume()}>Resume</button>}
          <button type="button" className="link" onClick={() => setHidden(true)}>Hide</button>
        </>
      )}
      {job?.status === 'done' && <Link className="link" href={draftHref}>{copy.check}</Link>}
      {job?.status === 'failed' && <span className="sub text-sm" role="status">{copy.stopped} stopped at {job.done} of {job.total} parts. You can start again.</span>}
      {problem && <span className="sub text-sm" role="alert">{problem}</span>}
    </span>
  );
}
