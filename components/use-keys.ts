import { useEffect } from 'react';

// Keyboard shortcuts for one screen. Quiet while a dialog is open, a modifier is held or a control has the key.
export function useKeys(onKey: (e: KeyboardEvent) => void) {
  useEffect(() => {
    const listen = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      const at = e.target as HTMLElement;
      if (at.closest('input, textarea, select, [contenteditable]')) return;
      if ((e.key === 'Enter' || e.key === ' ') && at.closest('button, a')) return; // the browser presses it already
      onKey(e);
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  });
}
