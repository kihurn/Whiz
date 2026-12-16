'use client';

import { usePathname, useRouter } from 'next/navigation';
import { startTransition, useEffect, useRef } from 'react';
import styles from './whiz-mascot.module.css';
import { ICONS } from './notes-icons';
import { WHIZ_RIG } from './whiz-rig';

// Whiz with the magnifier. He inspects once when the card appears (reduced motion stops it in the stylesheet).
function WhizLens() {
  const rig = useRef<SVGSVGElement>(null);
  useEffect(() => { rig.current?.setAttribute('data-emote', 'inspect'); }, []);
  return (
    <svg ref={rig} className={styles.rig} data-pose="encouraging" data-prop="magnifier" viewBox="370 150 1450 1770" width={150} fill="none" aria-hidden="true" dangerouslySetInnerHTML={{ __html: WHIZ_RIG }} />
  );
}

// One error screen for the notes routes. Try again fetches the page again.
export function NotesError({ reset }: { reset: () => void }) {
  const router = useRouter();
  const path = usePathname();
  const again = () => startTransition(() => { router.refresh(); reset(); });
  const sources = path.endsWith('/sources');
  const pages = /\/notes\/[^/]+\/[^/]+/.test(path) && !sources;
  if (pages) {
    return (
      <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
        <div className="errcard" role="alert">
          <WhizLens />
          <b>These pages didn’t load</b>
          <span className="sub text-sm">Your notes are safe. Check your connection and try again.</span>
          <button type="button" className="btn primary" onClick={again}>Try again</button>
        </div>
      </main>
    );
  }
  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="notice" role="alert">
        {ICONS.look}
        <div>
          <b>{sources ? 'We couldn’t load your sources' : 'We couldn’t load your notes'}</b>
          {sources ? 'Your files are safe.' : 'Your lectures are safe.'} Check your connection and try again.
          <button type="button" className="btn primary small" onClick={again}>Try again</button>
        </div>
      </div>
    </main>
  );
}
