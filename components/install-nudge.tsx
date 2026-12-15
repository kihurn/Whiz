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
    <section className="card flex items-center gap-3 px-4 py-3">
      <Link href="/install" className="flex min-h-11 flex-1 items-center">
        <b>Add Whiz to your Home Screen</b>
      </Link>
      <button
        type="button"
        className="btn min-h-11 px-3"
        aria-label="Dismiss"
        onClick={() => { try { localStorage.setItem(KEY, '1'); } catch {} setShow(false); }}
      >
        Not now
      </button>
    </section>
  );
}
