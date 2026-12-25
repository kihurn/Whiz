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
  documentId?: string;
  hasPdf?: boolean;
  subtopicId?: string;
  subtopicTitle?: string;
};

export type ChapterSubtopic = {
  id: string;
  title: string;
  chapterId: string;
  documentId: string | null;
};

const glide = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

export function NotesDocument({
  documentId,
  subjectId,
  subjectName,
  title,
  pages,
  chapterId,
  hasPdf = true,
  sections,
  subtopics,
  chapterIds,
}: Readonly<{
  documentId: string;
  subjectId: string;
  subjectName: string;
  title: string;
  pages: number;
  chapterId: string | null;
  hasPdf?: boolean;
  sections: DocumentSection[];
  subtopics?: ChapterSubtopic[];
  chapterIds?: string[];
}>) {
  const hasSubtopics = Boolean(subtopics && subtopics.length > 0);
  const pillItems = hasSubtopics
    ? subtopics!.map((st, idx) => ({ id: st.id, label: st.title, idx, targetDomId: `topic-${st.id}` }))
    : sections.map((s, idx) => ({ id: s.id, label: s.heading, idx, targetDomId: `s-${s.id}` }));

  // The side outline lists every section, grouped by subtopic where there are any.
  const groups = hasSubtopics
    ? subtopics!.map(st => ({ id: st.id, title: st.title, items: sections.filter(s => s.subtopicId === st.id) })).filter(g => g.items.length > 0)
    : [{ id: 'all', title: '', items: sections }];

  const [activeSection, setActiveSection] = useState<string>(sections[0]?.id ?? '');
  const activeId = hasSubtopics ? sections.find(s => s.id === activeSection)?.subtopicId ?? '' : activeSection;
  const held = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sideRef = useRef<HTMLElement>(null);
  const outlineDialog = useRef<HTMLDialogElement>(null);
  const pillsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = outlineDialog.current;
    if (!el) return;
    const onBackdropClick = (e: MouseEvent) => {
      if (e.target === el) el.close();
    };
    el.addEventListener('click', onBackdropClick);
    return () => el.removeEventListener('click', onBackdropClick);
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        if (held.current) return;
        const visible = entries
          .filter(e => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActiveSection(visible[0].target.id.slice('s-'.length));
      },
      { rootMargin: '-22% 0px -65% 0px', threshold: 0 },
    );
    for (const s of sections) {
      const el = document.getElementById(`s-${s.id}`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [sections]);

  useEffect(() => {
    const side = sideRef.current;
    const item = side?.querySelector<HTMLElement>('[aria-current]');
    if (side && item) side.scrollTo({ top: item.offsetTop - side.clientHeight / 2, behavior: glide() });
  }, [activeSection]);

  useEffect(() => {
    if (!activeId || !pillsRef.current) return;
    const btn = pillsRef.current.querySelector<HTMLElement>(`[data-pill="${activeId}"]`);
    btn?.scrollIntoView({ behavior: glide(), block: 'nearest', inline: 'center' });
  }, [activeId]);

  const jumpTo = (sectionId: string | undefined, domId: string) => {
    if (sectionId) setActiveSection(sectionId);
    // The chosen one stays marked: sections passed on the way, or a last one too short to reach the top, would unmark it.
    clearTimeout(held.current);
    held.current = setTimeout(() => { held.current = undefined; }, 1000);
    outlineDialog.current?.close();
    const el = document.getElementById(domId);
    el?.scrollIntoView({ behavior: glide(), block: 'start' });
  };
  const firstSection = (id: string) => (hasSubtopics ? sections.find(s => s.subtopicId === id)?.id : id);

  if (sections.length === 0) return null;

  const trainChapters = chapterIds && chapterIds.length > 0 ? chapterIds.join(',') : chapterId;

  return (
    <>
      {pillItems.length > 1 && (
        <div className="notes-bar" aria-label={hasSubtopics ? 'Subtopic navigation' : 'Section navigation'}>
          <div ref={pillsRef} className="notes-pills">
            {pillItems.map(p => (
              <button
                key={p.id}
                type="button"
                data-pill={p.id}
                className="notes-pill"
                aria-current={activeId === p.id ? 'true' : undefined}
                onClick={() => jumpTo(firstSection(p.id), p.targetDomId)}
              >
                <span className="tabular-nums opacity-75">{p.idx + 1}.</span> {p.label}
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

      <div className={sections.length > 1 ? 'notes-layout' : undefined}>
      {sections.length > 1 && (
        <nav ref={sideRef} className="notes-side" aria-label="On this page">
          {groups.map(g => (
            <div key={g.id} className="notes-side-group">
              {g.title && (
                <button type="button" className="notes-side-topic" data-on={activeId === g.id || undefined} onClick={() => jumpTo(g.items[0].id, `topic-${g.id}`)}>
                  {g.title}
                </button>
              )}
              <ol>
                {g.items.map(s => (
                  <li key={s.id}>
                    <button type="button" className="notes-side-item" aria-current={activeSection === s.id ? 'true' : undefined} onClick={() => jumpTo(s.id, `s-${s.id}`)}>
                      {s.heading}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </nav>
      )}
      <article className="notes-doc" aria-label={`${title} study guide`}>
        <header className="notes-doc-head">
          <p className="sub text-xs font-semibold">
            <Link href={`/path/${subjectId}`} className="hover:underline underline-offset-2">{subjectName}</Link>{' '}
            {hasSubtopics && subtopics && (
              <>
                <span aria-hidden="true">·</span> {subtopics.length} {subtopics.length === 1 ? 'topic' : 'topics'}{' '}
              </>
            )}
            <span aria-hidden="true">·</span> {sections.length} {sections.length === 1 ? 'section' : 'sections'}{' '}
            {pages > 0 && (
              <>
                <span aria-hidden="true">·</span> {pages} slides
              </>
            )}
          </p>
          <h1 className="mt-1">{title}</h1>
          <p className="sub mt-1.5 text-sm">
            Unified lecture notes with comparison tables, key terms, and page references.
          </p>
        </header>

        <div className="notes-sections">
          {sections.map((s, idx) => {
            const secDocId = s.documentId ?? documentId;
            const secHasPdf = s.hasPdf ?? hasPdf;
            const visualCount = s.figures.length + s.visualPages.length;
            const isFirstOfSubtopic = hasSubtopics
              && s.subtopicId
              && (idx === 0 || sections[idx - 1].subtopicId !== s.subtopicId);
            return (
              <section key={s.id} className="notes-sec" id={`s-${s.id}`}>
                {isFirstOfSubtopic && (
                  <div
                    id={`topic-${s.subtopicId}`}
                    className="notes-topic mb-4 scroll-mt-20 rounded-xl border border-[var(--green-border)] bg-[var(--green-tint)]/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="notes-topic-name font-[family-name:var(--font-display)] text-sm font-extrabold text-[var(--green-ink)]">
                      {s.subtopicTitle}
                    </span>
                    <Link className="link !min-h-8 text-xs" href={`/quiz?chapter=${s.subtopicId}`}>
                      Quiz this topic
                    </Link>
                  </div>
                )}

                <div className="notes-sec-head">
                  <span className="num tabular-nums" aria-hidden="true">{idx + 1}</span>
                  <div className="min-w-0 flex-[1_1_14rem]">
                    <h2>{s.heading}</h2>
                  </div>
                  <span className="notes-pages">
                    {s.relatedPages.map(n => (
                      secHasPdf
                        ? <PageZoom key={n} documentId={secDocId} pageNo={n} tag />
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

                {secHasPdf && visualCount > 0 && (
                  <div className={`figgrid mt-3${visualCount > 1 ? ' multi' : ''}`}>
                    {s.figures.map(f => (
                      <FigureZoom
                        key={f.id}
                        documentId={secDocId}
                        pageNo={f.pageNo}
                        crop={f}
                        caption={f.caption || `Diagram from slide pg${String(f.pageNo).padStart(2, '0')}`}
                      />
                    ))}
                    {s.visualPages.map(pageNo => (
                      <FigureZoom
                        key={`slide-${pageNo}`}
                        documentId={secDocId}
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

        {(chapterId || trainChapters) && (
          <footer className="notes-doc-foot">
            <div>
              <b className="block font-[family-name:var(--font-display)] text-base">Ready to test yourself?</b>
              <p className="sub text-sm">Practice questions and flashcards are pulled directly from these notes.</p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {chapterId && (
                <Link className="btn small primary" href={`/quiz?chapter=${chapterId}`}>
                  Quiz this stage
                </Link>
              )}
              {trainChapters && (
                <Link className={`btn small${chapterId ? '' : ' primary'}`} href={`/train?chapters=${trainChapters}`}>
                  Flashcards
                </Link>
              )}
            </div>
          </footer>
        )}
      </article>
      </div>

      <dialog
        ref={outlineDialog}
        className="addsheet"
        aria-label="Outline"
      >
        <div className="grab" aria-hidden="true" />
        <div className="sbox">
          <div className="flex items-center justify-between gap-2">
            <h2>{hasSubtopics ? 'Jump to topic' : 'Jump to section'}</h2>
            <button type="button" className="btn small" onClick={() => outlineDialog.current?.close()}>
              Close
            </button>
          </div>
          <ol className="notes-outline-list mt-3">
            {pillItems.map(p => (
              <li key={p.id}>
                <button
                  type="button"
                  className="notes-outline-item"
                  aria-current={activeId === p.id ? 'true' : undefined}
                  onClick={() => jumpTo(firstSection(p.id), p.targetDomId)}
                >
                  <span className="num tabular-nums">{p.idx + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-left font-semibold">{p.label}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </dialog>
    </>
  );
}
