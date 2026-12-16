'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Figure } from '@/lib/figures-db';
import type { Body } from '@/lib/notes-gen';
import type { PageLink } from '@/lib/page-links';
import { FigureZoom } from './figure-zoom';
import { PageZoom } from './page-zoom';
import { SectionBody } from './section-body';
import { VideoLinks } from './video-links';

export type DocumentSection = Body & {
  id: string;
  heading: string;
  sourcePages: number[];
  relatedPages: number[];
  visualPages: number[];
  checkReason: string | null;
  figures: Figure[];
  videos: PageLink[];
};

export function NotesDocument({
  documentId,
  subjectId,
  subjectName,
  title,
  pages,
  chapterId,
  hasPdf = true,
  sections,
}: {
  documentId: string;
  subjectId: string;
  subjectName: string;
  title: string;
  pages: number;
  chapterId: string | null;
  hasPdf?: boolean;
  sections: DocumentSection[];
}) {
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? '');
  const outlineDialog = useRef<HTMLDialogElement>(null);
  const pillsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (sections.length === 0) return;
    const nodes = sections
      .map(s => document.getElementById(`s-${s.id}`))
      .filter((el): el is HTMLElement => el !== null);
    if (nodes.length === 0) return;

    const observer = new IntersectionObserver(
      entries => {
        const visible = entries
          .filter(e => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) {
          const id = visible[0].target.id.replace(/^s-/, '');
          setActiveId(id);
        }
      },
      { rootMargin: '-22% 0px -65% 0px', threshold: 0 },
    );
    for (const n of nodes) observer.observe(n);
    return () => observer.disconnect();
  }, [sections]);

  useEffect(() => {
    if (!activeId || !pillsRef.current) return;
    const btn = pillsRef.current.querySelector<HTMLElement>(`[data-pill="${activeId}"]`);
    btn?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [activeId]);

  const jumpTo = (id: string) => {
    setActiveId(id);
    outlineDialog.current?.close();
    const el = document.getElementById(`s-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (sections.length === 0) return null;

  return (
    <>
      {sections.length > 1 && (
        <div className="notes-bar" aria-label="Section navigation">
          <div ref={pillsRef} className="notes-pills">
            {sections.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                data-pill={s.id}
                className="notes-pill"
                aria-current={activeId === s.id ? 'true' : undefined}
                onClick={() => jumpTo(s.id)}
              >
                <span className="tabular-nums opacity-75">{idx + 1}.</span> {s.heading}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="notes-outline-btn"
            aria-haspopup="dialog"
            onClick={() => outlineDialog.current?.showModal()}
          >
            Outline
          </button>
        </div>
      )}

      <article className="notes-doc" aria-label={`${title} study guide`}>
        <header className="notes-doc-head">
          <p className="sub text-xs font-semibold">
            <Link href={`/path/${subjectId}`} className="hover:underline underline-offset-2">{subjectName}</Link> <span aria-hidden="true">·</span> {sections.length} {sections.length === 1 ? 'section' : 'sections'} <span aria-hidden="true">·</span> {pages} slides
          </p>
          <h1 className="mt-1">{title}</h1>
          <p className="sub mt-1.5 text-sm">
            Unified lecture notes with slide diagrams, comparison tables, and clickable page references.
          </p>
        </header>

        <div className="notes-sections">
          {sections.map((s, idx) => {
            const visualCount = s.figures.length + s.visualPages.length;
            return (
              <section key={s.id} className="notes-sec" id={`s-${s.id}`}>
                <div className="notes-sec-head">
                  <span className="num tabular-nums" aria-hidden="true">{idx + 1}</span>
                  <div className="min-w-0 flex-1">
                    <h2>{s.heading}</h2>
                  </div>
                  <span className="notes-pages">
                    {s.relatedPages.map(n => (
                      hasPdf
                        ? <PageZoom key={n} documentId={documentId} pageNo={n} tag />
                        : <span key={n} className="ptag tabular-nums">pg{String(n).padStart(2, '0')}</span>
                    ))}
                  </span>
                </div>

                {s.checkReason && (
                  <p className="notes-check-note">
                    Check this section against the source slide.
                  </p>
                )}

                <SectionBody section={s} variant="document" />

                {s.videos.length > 0 && (
                  <div className="mt-3">
                    <VideoLinks links={s.videos} />
                  </div>
                )}

                {hasPdf && visualCount > 0 && (
                  <div className={`figgrid mt-3${visualCount > 1 ? ' multi' : ''}`}>
                    {s.figures.map(f => (
                      <FigureZoom
                        key={f.id}
                        documentId={documentId}
                        pageNo={f.pageNo}
                        crop={f}
                        caption={f.caption || `Diagram from slide pg${String(f.pageNo).padStart(2, '0')}`}
                      />
                    ))}
                    {s.visualPages.map(pageNo => (
                      <FigureZoom
                        key={`slide-${pageNo}`}
                        documentId={documentId}
                        pageNo={pageNo}
                        caption={`Visual slide pg${String(pageNo).padStart(2, '0')}`}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {chapterId && (
          <footer className="notes-doc-foot">
            <div>
              <b className="block font-[family-name:var(--font-display)] text-base">Ready to test yourself?</b>
              <p className="sub text-sm">Practice questions and flashcards are pulled directly from these notes.</p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link className="btn small primary" href={`/quiz?chapter=${chapterId}`}>
                Quiz this stage
              </Link>
              <Link className="btn small" href={`/train?chapters=${chapterId}`}>
                Flashcards
              </Link>
            </div>
          </footer>
        )}
      </article>

      <dialog
        ref={outlineDialog}
        className="addsheet"
        aria-label="Lecture outline"
        onClick={e => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="grab" aria-hidden="true" />
        <div className="sbox">
          <div className="flex items-center justify-between gap-2">
            <h2>Jump to section</h2>
            <button type="button" className="btn small" onClick={() => outlineDialog.current?.close()}>
              Close
            </button>
          </div>
          <ol className="notes-outline-list mt-3">
            {sections.map((s, idx) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="notes-outline-item"
                  aria-current={activeId === s.id ? 'true' : undefined}
                  onClick={() => jumpTo(s.id)}
                >
                  <span className="num tabular-nums">{idx + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-left font-semibold">{s.heading}</span>
                  <span className="sub text-xs tabular-nums whitespace-nowrap">
                    {s.relatedPages.length > 0 ? `pg${String(s.relatedPages[0]).padStart(2, '0')}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </dialog>
    </>
  );
}
