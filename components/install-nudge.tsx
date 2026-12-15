'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

const KEY = 'whiz:install-dismissed';

export function InstallNudge() {
  // null until mounted: the server and first client render match (nothing).
  const [show, setShow] = useState<boolean | null>(null);
  useEffect(() => {
    const standalone = matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    let dismissed = false;
    try { dismissed = localStorage.getItem(KEY) === '1'; } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only state, read after mount
    setShow(!standalone && !dismissed);
  }, []);
  if (!show) return null;
  return (
    <section className="flex items-center rounded-2xl border-2 border-(--green-border) bg-(--green-tint) pl-4 text-sm text-(--green-ink)">
      <Link href="/install" className="flex min-h-11 flex-1 items-center font-bold">Add Whiz to your Home Screen</Link>
      <button
        type="button"
        className="flex size-11 items-center justify-center text-xl font-bold"
        aria-label="Dismiss"
        onClick={() => { try { localStorage.setItem(KEY, '1'); } catch {} setShow(false); }}
      >
        &times;
      </button>
    </section>
  );
}
