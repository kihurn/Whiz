'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { JOBS_EVENT } from '@/lib/notes-events';

type Waiting = {
  jobs: { id: string; status: string; done: number; retryAfter: string | null }[];
  unread: { id: string; title: string }[];
};
const FAST_MS = 4000;
const CHAIN_MS = 350;
const SLOW_MS = 30_000;
const REFRESH_STATES = new Set(['saved', 'finished', 'paused', 'failed']);

function nextWaitMs(openCount: number, pausedCount: number): number {
  if (openCount > 0) return FAST_MS;
  if (pausedCount > 0) return SLOW_MS;
  return 0;
}

async function postRunJob(jobId: string): Promise<string | undefined> {
  try {
    const res = await fetch('/api/jobs/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jobId }),
    });
    if (!res.ok) return undefined;
    const json = (await res.json().catch(() => null)) as { state?: string } | null;
    return json?.state;
  } catch {
    return undefined;
  }
}

// Triggers background note/question jobs that are due (one single-batch run request at a time)
// and refreshes the screen as batches complete. `quiet`: a quiz or test is on.
export function useJobRunner(path: string, quiet: boolean) {
  const router = useRouter();
  const [kick, setKick] = useState(0);
  const running = useRef(false);
  const seen = useRef<string | null>(null);

  useEffect(() => {
    const wake = () => setKick(k => k + 1);
    window.addEventListener(JOBS_EVENT, wake);
    return () => window.removeEventListener(JOBS_EVENT, wake);
  }, []);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let chainTimer: ReturnType<typeof setTimeout>;

    const triggerDueJob = async (jobId: string) => {
      running.current = true;
      const state = await postRunJob(jobId);
      running.current = false;
      if (stop) return;
      if (!quiet && state && REFRESH_STATES.has(state)) {
        router.refresh();
      }
      if (state === 'saved') {
        clearTimeout(chainTimer);
        chainTimer = setTimeout(() => {
          if (!stop) setKick(k => k + 1);
        }, CHAIN_MS);
      }
    };

    const tick = async () => {
      const r = await fetch('/api/jobs').catch(() => null);
      const data = r?.ok ? (await r.json().catch(() => null)) as Waiting | null : null;
      if (stop) return;
      if (!data) { timer = setTimeout(() => void tick(), SLOW_MS); return; }
      const now = data.jobs.map(j => `${j.id}:${j.status}:${j.done}`).join();
      if (!quiet) {
        if (seen.current !== null && seen.current !== now) router.refresh();
        seen.current = now;
      }
      const open = data.jobs.filter(j => j.status === 'queued' || j.status === 'running');
      const paused = data.jobs.filter(j => j.status === 'paused');
      const due = open[0] ?? paused.find(j => j.retryAfter && Date.parse(j.retryAfter) <= Date.now());
      if (due && !running.current) {
        void triggerDueJob(due.id);
      }
      // Nothing open: stop looking until the screen changes or a job wakes this up.
      const wait = nextWaitMs(open.length, paused.length);
      if (wait) timer = setTimeout(() => void tick(), wait);
    };
    void tick();
    return () => { stop = true; clearTimeout(timer); clearTimeout(chainTimer); };
  }, [path, quiet, kick, router]);
}
