import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { JobButton } from '@/components/job-button';
import { ICONS } from '@/components/notes-icons';
import { PageImage } from '@/components/page-image';
import { PageZoom } from '@/components/page-zoom';
import { SectionBody } from '@/components/section-body';
import { VideoLinks } from '@/components/video-links';
import { isOwner, requireUser } from '@/lib/auth/server';
import { mayGenerate } from '@/lib/core-client';
import { isUuid } from '@/lib/db';
import { listFigures } from '@/lib/figures-db';
import { exec } from '@/lib/jobs-server';
import { lectureStatus } from '@/lib/lecture-status';
import { documentWithPages } from '@/lib/notes-db';
import { latestJobs } from '@/lib/notes-gen';
import { isFlagged } from '@/lib/notes-read';
import { loadNotes } from '@/lib/notes-sections';
import { attachFigures } from '@/lib/notes-view';

// A lecture's Notes: the sections, each with its pictures, videos and the slides it was written from.
export default async function NotesPage({ params }: { params: Promise<{ subjectId: string; documentId: string }> }) {
  const user = await requireUser();
  const { subjectId, documentId } = await params;
  const doc = isUuid(documentId) ? await documentWithPages(user.id, documentId) : null;
  if (!doc || doc.subjectId !== subjectId) notFound();
  const owner = isOwner(user.email);
  const figures = (await listFigures(exec, user.id, doc.id)).filter(f => f.kept);
  const sections = attachFigures(await loadNotes(exec, user.id, doc.id), figures);
  const [notes, questions] = await Promise.all([latestJobs(exec, user.id, 'notes'), latestJobs(exec, user.id, 'questions')]);
  const flagged = doc.saved.filter(p => (p.source === 'layer' || p.source === 'ocr') && isFlagged(p.quality)).length;
  const status = lectureStatus({
    read: doc.reviewed && doc.saved.length >= doc.pages, ready: sections.length > 0, flagged,
    notes: notes.find(j => j.documentId === doc.id), questions: questions.find(j => j.documentId === doc.id),
  });
  const links = new Map(doc.saved.map(p => [p.pageNo, p.links]));
  const base = `/notes/${subjectId}/${doc.id}`;

  return (
    <main className="flex flex-col p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-10">
      <div className="flex items-center gap-2">
        <BackLink href={`/notes/${subjectId}`} label="Back to lecture notes" />
        <p className="sub min-w-0 flex-1 truncate text-sm">Lecture notes</p>
        {owner && <Link className="iconbtn" href={`${base}/edit`} aria-label="Edit notes and questions">{ICONS.edit}</Link>}
      </div>
      <h1 className="mt-3">{doc.title}</h1>
      {(status.busy || status.action) && (
        <div className="notice mt-3">
          {ICONS.look}
          <div className="flex flex-col items-start gap-2">
            <span role="status">{status.text}</span>
            {status.action && owner && mayGenerate(user.email) && <JobButton {...status.action} />}
          </div>
        </div>
      )}
      {owner && flagged > 0 && <Link className="link self-start" href={`${base}/review`}>Check {flagged} {flagged === 1 ? 'page' : 'pages'}</Link>}
      {sections.length === 0 && !status.busy && !status.action && <p className="card sub mt-3 p-6 text-center">No notes yet</p>}
      {sections.map(s => (
        <section key={s.id} className="nsec" id={`s-${s.id}`}>
          <div className="ghead flex-wrap">
            <h2>{s.heading}</h2>
            <span className="flex flex-wrap items-center gap-1">
              {s.sourcePages.map(n => <PageZoom key={n} documentId={doc.id} pageNo={n} tag />)}
              {s.checkReason && <span className="chip check">check this against the slide</span>}
            </span>
          </div>
          <SectionBody section={s} />
          {s.figures.map(f => (
            <figure key={f.id} className="mt-2.5">
              <PageImage documentId={doc.id} pageNo={f.pageNo} crop={f} label={f.caption || `Picture from page ${f.pageNo}`} />
              {f.caption && <figcaption className="sub mt-1 text-sm">{f.caption}</figcaption>}
            </figure>
          ))}
          <VideoLinks links={[...new Map(s.sourcePages.flatMap(n => links.get(n) ?? []).map(l => [l.url, l])).values()]} />
        </section>
      ))}
    </main>
  );
}
