'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { activeIndex, pillLabel } from '@/lib/notes-view';
import { BackLink } from './back-link';
import { ICONS } from './notes-icons';
import type { PageLink } from '@/lib/page-links';
import { PageZoom } from './page-zoom';
import { VideoLinks } from './video-links';

type Page = { pageNo: number; title: string; text: string; read: boolean; links: PageLink[] };
type Doc = { id: string; title: string; subjectId: string; reviewed: boolean; hasText: boolean };

const LOCK_MS = 900; // a tap-scroll pauses the pill sync so the pill does not flicker

export function NotesView({ doc, pages, owner, startPage }: { doc: Doc; pages: Page[]; owner: boolean; startPage: number }) {
  const [tab, setTab] = useState<'original' | 'guide'>('original');
  const [active, setActive] = useState(0);
  const bar = useRef<HTMLElement>(null);
  const lock = useRef(0);

  const follow = useCallback((i: number) => {
    setActive(i);
    const pill = bar.current?.children[i] as HTMLElement | undefined;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (pill && bar.current) bar.current.scrollTo({ left: pill.offsetLeft - (bar.current.clientWidth - pill.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' });
  }, []);

  const jump = useCallback((i: number) => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    lock.current = Date.now() + LOCK_MS;
    follow(i);
    document.getElementById(`o-p${i + 1}`)?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }, [follow]);

  // Scrolling moves the pill: the last section whose top has passed the bar.
  useEffect(() => {
    if (tab !== 'original') return;
    let frame = 0;
    const sync = () => {
      if (Date.now() < lock.current) return;
      const line = (bar.current?.getBoundingClientRect().bottom ?? 0) + 12;
      const tops = pages.map(p => document.getElementById(`o-p${p.pageNo}`)?.getBoundingClientRect().top ?? Infinity);
      follow(activeIndex(tops, line));
    };
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(sync); };
    addEventListener('scroll', onScroll, { passive: true });
    return () => { removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, [tab, pages, follow]);

  // Opened on a page (Edit sends you back here, the quiz sheet links here).
  useEffect(() => {
    if (startPage >= 1 && startPage <= pages.length) requestAnimationFrame(() => jump(startPage - 1));
    // once, on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editHref = `/notes/${doc.subjectId}/${doc.id}/review?page=${(pages[active]?.pageNo ?? 1)}`;
  const tabs = (['original', 'guide'] as const).map(t => (
    <button key={t} type="button" role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls="notes-panel" onClick={() => setTab(t)}>{t === 'original' ? 'Original pages' : 'Study guide'}</button>
  ));

  return (
    <>
      <main className="flex flex-col gap-3 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-2">
        <div className="flex items-center gap-2">
          <BackLink href={`/notes/${doc.subjectId}`} label="Back to lecture notes" />
          <p className="sub min-w-0 flex-1 truncate text-sm">Lecture notes</p>
          {owner && doc.hasText && <Link className="btn small" href={editHref}>{ICONS.edit}Edit</Link>}
        </div>
        <h1>{doc.title}</h1>
        <div className="seg2" role="tablist" aria-label="Notes view">{tabs}</div>
      </main>
      {tab === 'guide' ? (
        <main id="notes-panel" role="tabpanel" aria-labelledby="tab-guide" className="flex flex-col gap-3 px-4 pb-10">
          <div className="notice" role="status">
            {ICONS.look}
            <div><b>The study guide isn’t ready yet</b>It appears after the lecture is checked and approved. The original pages are ready now.
              <button type="button" className="btn small" onClick={() => setTab('original')}>Open original pages</button></div>
          </div>
        </main>
      ) : !doc.hasText ? (
        <main id="notes-panel" role="tabpanel" aria-labelledby="tab-original" className="flex flex-col gap-3 px-4 pb-10">
          <div className="notice" role="status">
            {ICONS.look}
            <div><b>Notes aren’t ready yet</b>This lecture hasn’t been read yet. Check back soon.
              <Link className="btn small" href={`/notes/${doc.subjectId}`}>Back to lecture notes</Link></div>
          </div>
        </main>
      ) : (
        <>
          <nav ref={bar} className="npills" aria-label="Pages">
            {pages.map((p, i) => (
              <button key={p.pageNo} type="button" className="npill" aria-current={i === active ? 'true' : undefined} onClick={() => jump(i)}>{p.pageNo} · {pillLabel(p.title)}</button>
            ))}
          </nav>
          <main id="notes-panel" role="tabpanel" aria-labelledby="tab-original" className="px-4 pb-10">
            {!doc.reviewed && (
              <div className="notice mt-3" role="status">
                {ICONS.look}
                <div><b>This lecture hasn’t been checked yet</b>Some of the text may be off. The page pictures are exact.</div>
              </div>
            )}
            {pages.map(p => (
              <section key={p.pageNo} className="osec" id={`o-p${p.pageNo}`}>
                <div className="ghead"><span className="ptag">p. {p.pageNo}</span><h2>{p.title}</h2></div>
                <div className="mb-2.5"><PageZoom documentId={doc.id} pageNo={p.pageNo} /></div>
                <VideoLinks links={p.links} />
                <div className="card ptext">{p.read ? p.text : <span className="sub">This page has not been read yet.</span>}</div>
              </section>
            ))}
          </main>
        </>
      )}
    </>
  );
}
