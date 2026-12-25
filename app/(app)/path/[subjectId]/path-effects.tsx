'use client';

import { useEffect } from 'react';

// Opens the path at the stage or test done last (the next stage if none) and pauses the loops of rows that are off screen.
export function PathEffects({ at }: Readonly<{ at?: string }>) {
  useEffect(() => {
    const row = at && document.querySelector(`[data-stage="${CSS.escape(at)}"]`);
    (row || document.querySelector('.current'))?.scrollIntoView({ block: 'center' });
  }, [at]);
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.classList.toggle('paused', !entry.isIntersecting);
    });
    document.querySelectorAll('.trail li').forEach(row => observer.observe(row));
    return () => observer.disconnect();
  }, []);
  return null;
}
