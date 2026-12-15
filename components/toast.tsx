'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

// A short message above the bottom nav. Render `toast` once; call `show(text)` after something changed.
export function useToast(): { show: (text: string) => void; toast: ReactNode } {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((next: string) => {
    setText(next);
    setOpen(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), 1800);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  // The text stays while it fades out. Always in the page, so screen readers hear it change.
  const toast = <div className="toast" role="status" data-open={open ? '' : undefined}>{text}</div>;
  return { show, toast };
}
