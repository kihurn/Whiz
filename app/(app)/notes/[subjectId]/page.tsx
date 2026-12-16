import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { ICONS, Seed } from '@/components/notes-icons';
import { requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { exec } from '@/lib/jobs-server';
import { lectureStatus } from '@/lib/lecture-status';
import { subjectStages } from '@/lib/notes-db';
import { latestJobs } from '@/lib/notes-gen';

// The learner's Lecture notes: one row per stage with its lecture and where its notes are.
export default async function LectureNotes({ params }: { params: Promise<{ subjectId: string }> }) {
  await requireUser();
  const { subjectId } = await params;
  const data = isUuid(subjectId) ? await subjectStages(subjectId) : null;
  if (!data) notFound();
  const [notes, questions] = await Promise.all([latestJobs(exec, 'notes'), latestJobs(exec, 'questions')]);

  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-2.5">
        <BackLink href={`/path/${subjectId}`} label={`Back to ${data.name}`} />
        <p className="sub min-w-0 flex-1 truncate font-(family-name:--font-display) text-[1.05rem] leading-[1.15] font-bold">{data.name}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Lecture notes</h1>
        <Link href={`/notes/${subjectId}/import`} className="btn small whitespace-nowrap">Add study material</Link>
      </div>
      {data.stages.length === 0 ? (
        <div className="lec empty">
          <Seed />
          <b className="font-[family-name:var(--font-display)] text-[1.05rem] font-extrabold">No study material yet</b>
          <p className="sub mt-1 text-sm">Tap Add study material above or the green + below to add notes and questions.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {data.stages.map(({ chapterId, title, doc }) => {
            if (!doc) {
              return (
                <li key={chapterId} className="lec empty !flex !items-center !p-3 !text-left">
                  <span className="doc">{ICONS.doc}</span>
                  <span className="body"><b className="sub">{title}</b><span className="file">No notes yet</span></span>
                </li>
              );
            }
            const status = lectureStatus({
              read: doc.reviewed && doc.saved >= doc.pages, ready: doc.ready, flagged: 0,
              notes: notes.find(j => j.documentId === doc.id), questions: questions.find(j => j.documentId === doc.id),
            });
            return (
              <li key={chapterId} className="lec items-center">
                <Link className="rowlink" href={`/notes/${subjectId}/${doc.id}`}>
                  <span className="doc">{ICONS.doc}</span>
                  <span className="body"><b>{title}</b><span className="file">{status.text}</span></span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
