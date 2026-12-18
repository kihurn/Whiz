import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { NotesDocument, type ChapterSubtopic, type DocumentSection } from '@/components/notes-document';
import { ICONS } from '@/components/notes-icons';
import { isOwner, requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { listFigures } from '@/lib/figures-db';
import { exec } from '@/lib/jobs-server';
import { documentWithPages, loadChapterDocuments } from '@/lib/notes-db';
import { loadNotes } from '@/lib/notes-sections';
import { attachDocumentVisuals } from '@/lib/notes-view';

export default async function ChapterNotesPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ subjectId: string }>;
  searchParams: Promise<{ name?: string | string[] }>;
}>) {
  const user = await requireUser();
  const { subjectId } = await params;
  const { name } = await searchParams;
  const chapterTitle = typeof name === 'string' ? name.trim() : '';
  const data = isUuid(subjectId) && chapterTitle ? await loadChapterDocuments(subjectId, chapterTitle) : null;
  if (!data) notFound();

  const owner = isOwner(user.email);
  const subtopics: ChapterSubtopic[] = [];
  const allSections: DocumentSection[] = [];
  let totalPages = 0;

  for (const item of data.items) {
    subtopics.push({
      id: item.chapterId,
      title: item.stageTitle,
      chapterId: item.chapterId,
      documentId: item.docId,
    });
    if (!item.docId) continue;
    totalPages += item.pages;
    const [doc, figures, rawSections] = await Promise.all([
      documentWithPages(item.docId),
      listFigures(exec, item.docId),
      loadNotes(exec, item.docId),
    ]);
    const attached = attachDocumentVisuals(
      rawSections,
      figures.filter(f => f.kept),
      (doc?.saved ?? []).map(p => ({ pageNo: p.pageNo, kind: p.kind, links: p.links })),
    );
    for (const sec of attached) {
      allSections.push({
        ...sec,
        documentId: item.docId,
        hasPdf: item.hasPdf,
        subtopicId: item.chapterId,
        subtopicTitle: item.stageTitle,
      });
    }
  }

  const firstDocId = data.items.find(i => i.docId)?.docId ?? '';

  return (
    <main className="notes-main flex flex-col p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-10">
      <div className="flex items-center gap-2.5">
        <BackLink href={`/notes/${subjectId}`} label="Back to lecture notes" />
        <p className="sub min-w-0 flex-1 truncate font-(family-name:--font-display) text-[1.05rem] leading-[1.15] font-bold">Lecture notes</p>
        {owner && firstDocId && (
          <Link className="iconbtn" href={`/notes/${subjectId}/${firstDocId}/edit`} aria-label="Edit notes and questions">
            {ICONS.edit}
          </Link>
        )}
      </div>

      {allSections.length === 0 ? (
        <div className="card mt-4 p-6 text-center">
          <h1 className="text-lg">{data.chapterTitle}</h1>
          <p className="sub mt-2 text-sm">No notes generated for this chapter yet.</p>
        </div>
      ) : (
        <div className="mt-3">
          <NotesDocument
            documentId={firstDocId}
            subjectId={subjectId}
            subjectName={data.subjectName}
            title={data.chapterTitle}
            pages={totalPages}
            chapterId={null}
            chapterIds={data.items.map(i => i.chapterId)}
            hasPdf={false}
            sections={allSections}
            subtopics={subtopics}
          />
        </div>
      )}
    </main>
  );
}
