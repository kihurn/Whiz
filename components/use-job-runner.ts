'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { JOBS_EVENT } from '@/lib/notes-events';
import type { useLectureWork } from './use-lecture-work';

type Waiting = {
  jobs: { id: string; status: string; done: number; retryAfter: string | null }[];
  unread: { id: string; title: string }[];
};
const FAST_MS = 4000;
const CHAIN_MS = 350;
const SLOW_MS = 30_000;

// Runs everything by itself while the app is open: finishes reading uploaded lectures, triggers the job that is
// due (one single-batch run request at a time) and refreshes the screen as batches complete. `quiet`: a quiz or test is on.
export function useJobRunner(path: string, quiet: boolean, work: ReturnType<typeof useLectureWork>) {
  const router = useRouter();
  const [kick, setKick] = useState(0);
  const running = useRef(false);
  const seen = useRef<string | null>(null);
  const tried = useRef(new Set<string>()); // lectures read once per visit, so a broken PDF does not loop
  const latest = useRef(work);
  useEffect(() => { latest.current = work; });

  useEffect(() => {
    const wake = () => setKick(k => k + 1);
    window.addEventListener(JOBS_EVENT, wake);
    return () => window.removeEventListener(JOBS_EVENT, wake);
  }, []);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let chainTimer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const r = await fetch('/api/jobs').catch(() => null);
      const data = r?.ok ? (await r.json().catch(() => null)) as Waiting | null : null;
      if (stop) return;
      if (!data) { timer = setTimeout(() => void tick(), SLOW_MS); return; }
      const now = data.jobs.map(j => `${j.id}:${j.status}:${j.done}`).join();
      if (!quiet) {
        if (seen.current !== null && seen.current !== now) router.refresh();
        seen.current = now;
        const next = data.unread.find(d => !tried.current.has(d.id));
        if (next && !latest.current.isBusy()) { tried.current.add(next.id); latest.current.startRead(next.id, next.title); }
      }
      const open = data.jobs.filter(j => j.status === 'queued' || j.status === 'running');
      const paused = data.jobs.filter(j => j.status === 'paused');
      const due = open[0] ?? paused.find(j => j.retryAfter && Date.parse(j.retryAfter) <= Date.now());
      if (due && !running.current) {
        running.current = true;
        void fetch('/api/jobs/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jobId: due.id }) })
          .then(res => (res.ok ? res.json().catch(() => null) : null) as Promise<{ state?: string } | null>)
          .catch(() => null)
          .then(res => {
            running.current = false;
            if (stop) return;
            const state = res?.state;
            if (!quiet && (state === 'saved' || state === 'finished' || state === 'paused' || state === 'failed')) {
              router.refresh();
            }
            if (state === 'saved') {
              clearTimeout(chainTimer);
              chainTimer = setTimeout(() => { if (!stop) setKick(k => k + 1); }, CHAIN_MS);
            }
          });
      }
      // Nothing open: stop looking until the screen changes or an upload wakes this up.
      const wait = open.length ? FAST_MS : paused.length || data.unread.some(d => !tried.current.has(d.id)) ? SLOW_MS : 0;
      if (wait) timer = setTimeout(() => void tick(), wait);
    };
    void tick();
    return () => { stop = true; clearTimeout(timer); clearTimeout(chainTimer); };
  }, [path, quiet, kick, router]);
}
