import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { JobButton } from '@/components/job-button';
import { NotesDocument } from '@/components/notes-document';
import { ICONS } from '@/components/notes-icons';
import { isOwner, requireUser } from '@/lib/auth/server';
import { mayGenerate } from '@/lib/core-client';
import { isUuid } from '@/lib/db';
import { listFigures } from '@/lib/figures-db';
import { exec } from '@/lib/jobs-server';
import { lectureProgress, lectureStatus } from '@/lib/lecture-status';
import { documentWithPages } from '@/lib/notes-db';
import { latestJobs } from '@/lib/notes-gen';
import { isFlagged } from '@/lib/notes-read';
import { loadNotes } from '@/lib/notes-sections';
import { attachDocumentVisuals } from '@/lib/notes-view';

// A lecture's Notes: unified whole-page study guide with inline slide diagrams, videos, tables, and page references.
export default async function NotesPage({ params }: { params: Promise<{ subjectId: string; documentId: string }> }) {
  const user = await requireUser();
  const { subjectId, documentId } = await params;
  const doc = isUuid(documentId) ? await documentWithPages(documentId) : null;
  if (!doc || doc.subjectId !== subjectId) notFound();
  const owner = isOwner(user.email);
  const figures = (await listFigures(exec, doc.id)).filter(f => f.kept);
  const rawSections = await loadNotes(exec, doc.id);
  const sections = attachDocumentVisuals(
    rawSections,
    figures,
    doc.saved.map(p => ({ pageNo: p.pageNo, kind: p.kind, links: p.links })),
  );
  const [notes, questions] = await Promise.all([latestJobs(exec, 'notes'), latestJobs(exec, 'questions')]);
  const nJob = notes.find(j => j.documentId === doc.id);
  const qJob = questions.find(j => j.documentId === doc.id);
  const flagged = doc.saved.filter(p => (p.source === 'layer' || p.source === 'ocr') && isFlagged(p.quality)).length;
  const status = lectureStatus({
    read: doc.reviewed && doc.saved.length >= doc.pages, ready: sections.length > 0, flagged,
    notes: nJob, questions: qJob,
  });
  const progress = lectureProgress({ notes: nJob, questions: qJob });
  const base = `/notes/${subjectId}/${doc.id}`;

  return (
    <main className="notes-main flex flex-col p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-10">
      <div className="flex items-center gap-2.5">
        <BackLink href={`/notes/${subjectId}`} label="Back to lecture notes" />
        <p className="sub min-w-0 flex-1 truncate font-(family-name:--font-display) text-[1.05rem] leading-[1.15] font-bold">Lecture notes</p>
        {owner && <Link className="iconbtn" href={`${base}/edit`} aria-label="Edit notes and questions">{ICONS.edit}</Link>}
      </div>

      {(status.busy || status.action) && (
        <div className="notice mt-3">
          {ICONS.look}
          <div className="min-w-0 flex-1 flex flex-col items-start gap-2">
            <span role="status">{status.text}</span>
            {progress && (
              <div className={`pbar w-full${progress.paused || progress.failed ? ' warn' : ''}`} role="progressbar" aria-label={`Generating ${progress.what}`} aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
                <i style={{ width: `${progress.percent}%` }} />
              </div>
            )}
            {status.action && owner && mayGenerate(user.email) && <JobButton {...status.action} />}
          </div>
        </div>
      )}

      {owner && flagged > 0 && (
        <Link className="link self-start mt-1" href={`${base}/review`}>
          Check {flagged} {flagged === 1 ? 'page' : 'pages'}
        </Link>
      )}

      {sections.length === 0 ? (
        !status.busy && !status.action && (
          <div className="card mt-4 p-6 text-center">
            <h1 className="text-lg">{doc.title}</h1>
            <p className="sub mt-2 text-sm">No notes generated yet.</p>
          </div>
        )
      ) : (
        <div className="mt-3">
          <NotesDocument
            documentId={doc.id}
            subjectId={subjectId}
            subjectName={doc.subjectName}
            title={doc.title}
            pages={doc.pages}
            chapterId={doc.chapterId}
            hasPdf={doc.hasPdf}
            sections={sections}
          />
        </div>
      )}
    </main>
  );
}
