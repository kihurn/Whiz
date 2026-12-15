'use client';

import { useEffect } from 'react';
import { activeMs } from '@/lib/goal';
import { logStudy } from './actions';

// Item times live under the round id, so a round resumed after a reload keeps its total.
const memory = new Map<string, number[]>();
const storageKey = (id: string) => `study:${id}`;

function read(id: string): number[] {
  const cached = memory.get(id);
  if (cached) return cached;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(id)) ?? '[]');
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function write(id: string, times: number[]) {
  memory.set(id, times);
  try {
    localStorage.setItem(storageKey(id), JSON.stringify(times));
  } catch {} // storage blocked or full: the in-memory copy still counts
}

function send(id: string, finished = false) {
  const ms = activeMs(read(id));
  if (ms === 0) return;
  // shortcut: a send lost to a closed tab or no network is only retried by a later send for the same round.
  logStudy(id, ms).then(() => {
    if (!finished) return;
    try {
      localStorage.removeItem(storageKey(id));
    } catch {}
  }).catch(error => console.error(error));
}

/**
 * Study time for the daily goal. `id` is a client-made uuid, one per round, kept with the round.
 * `step` is the number of the item on screen (0, 1, 2...). Change it only when the learner moves on,
 * give a card that comes back a new number, and pass null once the round is over.
 * The clock stops while the page is hidden. The total is sent on finish, on leaving and on hiding.
 */
export function useStudyTime(id: string, step: number | null): void {
  useEffect(() => {
    if (step === null) return send(id, true);
    let since = document.hidden ? null : performance.now();
    const stop = () => {
      if (since === null) return;
      const times = [...read(id)];
      times[step] = (times[step] ?? 0) + performance.now() - since;
      since = null;
      write(id, times);
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
        send(id);
      } else since ??= performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [id, step]);

  // Early exit. Declared after the clock, so its cleanup has stored the last item by now.
  useEffect(() => () => send(id), [id]);
}
