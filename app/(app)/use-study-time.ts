'use client';

import { useEffect } from 'react';
import { activeMs, localDay } from '@/lib/goal';
import { dayId } from '@/lib/study';

// Item times are stored per user, round and day, so a round resumed after a reload keeps its total.
const memory = new Map<string, number[]>();

// The stored key ends with the study_log id. All days of one round share the prefix.
const roundPrefix = (userId: string, roundId: string) => `study:${userId}:${roundId.slice(0, 28)}`;
const todayKey = (userId: string, roundId: string) =>
  `study:${userId}:${dayId(roundId, localDay(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone))}`;

function read(key: string): number[] {
  const cached = memory.get(key);
  if (cached) return cached;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function write(key: string, times: number[]) {
  memory.set(key, times);
  try {
    localStorage.setItem(key, JSON.stringify(times));
  } catch {} // storage blocked or full: the in-memory copy still counts
}

function clear(key: string) {
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {}
}

function send(key: string, finished = false) {
  const ms = activeMs(read(key));
  if (ms === 0) return;
  // shortcut: a send lost to no network is only retried by a later send for the same round and day.
  fetch('/api/study', {
    method: 'POST',
    body: JSON.stringify({ id: key.slice(key.lastIndexOf(':') + 1), ms }),
    keepalive: true,
    redirect: 'error', // a redirect to the login page must not pass for a saved time
  }).then(response => {
    if (!response.ok) throw new Error(`study time not saved: ${response.status}`);
    if (finished) clear(key);
  }).catch(error => console.error(error));
}

function finish(userId: string, roundId: string) {
  const keys = new Set(memory.keys());
  try {
    for (const key of Object.keys(localStorage)) keys.add(key);
  } catch {}
  for (const key of keys) if (key.startsWith(roundPrefix(userId, roundId))) send(key, true);
}

/**
 * Study time for the daily goal. Mount it only once the round is known, because a null step
 * means finished. `roundId` is a client-made uuid, one per round, kept with the round.
 * `step` is the number of the item on screen (0, 1, 2...). Change it only when the learner moves on,
 * give a card that comes back a new number, and pass null once the round is over.
 * 'paused' runs no clock and keeps the times: the round goes on later.
 * The clock stops while the page is hidden. The total is sent on each move, on leaving and on hiding.
 * Time on an item counts for the device's local day on which it was (re)shown.
 */
export function useStudyTime(userId: string, roundId: string, step: number | null | 'paused'): void {
  useEffect(() => {
    if (step === 'paused') return;
    if (step === null) return finish(userId, roundId);
    let key = '';
    let since: number | null = null;
    const start = () => {
      if (document.hidden || since !== null) return;
      key = todayKey(userId, roundId);
      since = performance.now();
    };
    const stop = () => {
      if (since === null) return;
      const times = [...read(key)];
      times[step] = (times[step] ?? 0) + performance.now() - since;
      since = null;
      write(key, times);
      // Sending on every move also dates a day's row before midnight can pass.
      send(key);
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, [userId, roundId, step]);
}
