'use client';

import { useEffect } from 'react';

// Opens the path at the current stage and pauses the loops of rows that are off screen.
export function PathEffects() {
  useEffect(() => {
    document.querySelector('.current')?.scrollIntoView({ block: 'center' });
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) entry.target.classList.toggle('paused', !entry.isIntersecting);
    });
    document.querySelectorAll('.trail li').forEach(row => observer.observe(row));
    return () => observer.disconnect();
  }, []);
  return null;
}
