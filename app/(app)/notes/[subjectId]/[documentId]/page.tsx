import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { ICONS } from '@/components/notes-icons';
import { PageImage } from '@/components/page-image';
import { PageZoom } from '@/components/page-zoom';
import { SectionBody } from '@/components/section-body';
import { VideoLinks } from '@/components/video-links';
import { isOwner, requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { listFigures } from '@/lib/figures-db';
import { exec } from '@/lib/jobs-server';
import { documentWithPages } from '@/lib/notes-db';
import { approvedNotes } from '@/lib/notes-draft';
import { attachFigures } from '@/lib/notes-view';

// A lecture's Notes: the approved sections, each with its pictures, videos and the slides it was written from.
export default async function NotesPage({ params }: { params: Promise<{ subjectId: string; documentId: string }> }) {
  const user = await requireUser();
  const { subjectId, documentId } = await params;
  const doc = isUuid(documentId) ? await documentWithPages(user.id, documentId) : null;
  if (!doc || doc.subjectId !== subjectId) notFound();
  const owner = isOwner(user.email);
  const figures = (await listFigures(exec, user.id, doc.id)).filter(f => f.kept);
  const sections = attachFigures(await approvedNotes(exec, user.id, doc.id), figures);
  const links = new Map(doc.saved.map(p => [p.pageNo, p.links]));
  const base = `/notes/${subjectId}/${doc.id}`;

  return (
    <main className="flex flex-col p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-10">
      <div className="flex items-center gap-2">
        <BackLink href={`/notes/${subjectId}`} label="Back to lecture notes" />
        <p className="sub min-w-0 flex-1 truncate text-sm">Lecture notes</p>
        {owner && doc.saved.length > 0 && <Link className="btn small" href={`${base}/review`}>Fix text</Link>}
        {owner && <Link className="btn small" href={`${base}/draft`}>{ICONS.edit}Edit notes</Link>}
      </div>
      <h1 className="mt-3">{doc.title}</h1>
      {sections.length === 0 && (
        <div className="notice mt-3" role="status">
          {ICONS.look}
          <div><b>Notes are being prepared</b>Check back soon.</div>
        </div>
      )}
      {sections.map(s => (
        <section key={s.id} className="nsec" id={`s-${s.id}`}>
          <div className="ghead flex-wrap">
            <h2>{s.heading}</h2>
            <span className="flex flex-wrap">{s.sourcePages.map(n => <PageZoom key={n} documentId={doc.id} pageNo={n} tag />)}</span>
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
