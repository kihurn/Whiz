import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { ICONS, Seed } from '@/components/notes-icons';
import { requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { exec } from '@/lib/jobs-server';
import { lectureStatus } from '@/lib/lecture-status';
import { subjectStages, type StageNotes } from '@/lib/notes-db';
import { latestJobs } from '@/lib/notes-gen';

function formatChapterStatusSummary(
  topicLabel: string,
  stageCount: number,
  readyCount: number,
  singleStatus: string | null,
): string {
  if (singleStatus) return `${topicLabel} · ${singleStatus}`;
  if (readyCount === stageCount) return `${topicLabel} · Ready`;
  if (readyCount > 0) return `${topicLabel} · ${readyCount} of ${stageCount} ready`;
  return `${topicLabel} · No notes yet`;
}

// Lecture notes grouped into Chapter Note Cards (Subject -> Chapter -> Topics/Stages).
export default async function LectureNotes({ params }: Readonly<{ params: Promise<{ subjectId: string }> }>) {
  await requireUser();
  const { subjectId } = await params;
  const data = isUuid(subjectId) ? await subjectStages(subjectId) : null;
  if (!data) notFound();
  const [notes, questions] = await Promise.all([latestJobs(exec, 'notes'), latestJobs(exec, 'questions')]);

  const groups: { chapterTitle: string; stages: StageNotes[] }[] = [];
  const byName = new Map<string, StageNotes[]>();
  for (const st of data.stages) {
    let bucket = byName.get(st.chapterTitle);
    if (!bucket) {
      bucket = [];
      byName.set(st.chapterTitle, bucket);
      groups.push({ chapterTitle: st.chapterTitle, stages: bucket });
    }
    bucket.push(st);
  }

  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-2.5">
        <BackLink href={`/path/${subjectId}`} label={`Back to ${data.name}`} />
        <p className="sub min-w-0 flex-1 truncate font-(family-name:--font-display) text-[1.05rem] leading-[1.15] font-bold">{data.name}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Lecture notes</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/notes/${subjectId}/sources`} className="btn small whitespace-nowrap">Manage sources</Link>
          <Link href={`/notes/${subjectId}/import`} className="btn small primary whitespace-nowrap">Add study material</Link>
        </div>
      </div>
      {groups.length === 0 ? (
        <div className="lec empty">
          <Seed />
          <b className="font-[family-name:var(--font-display)] text-[1.05rem] font-extrabold">No study material yet</b>
          <p className="sub mt-1 text-sm">Tap Add study material above or the green + below to add notes and questions.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {groups.map(group => {
            const withDoc = group.stages.filter(s => s.doc !== null);
            const readyCount = withDoc.filter(s => s.doc!.ready).length;
            const singleStatus = withDoc.length === 1 && group.stages.length === 1
              ? lectureStatus({
                read: withDoc[0].doc!.reviewed && withDoc[0].doc!.saved >= withDoc[0].doc!.pages,
                ready: withDoc[0].doc!.ready,
                flagged: 0,
                notes: notes.find(j => j.documentId === withDoc[0].doc!.id),
                questions: questions.find(j => j.documentId === withDoc[0].doc!.id),
              }).text
              : null;

            const topicLabel = group.stages.length === 1 ? '1 topic' : `${group.stages.length} topics`;
            const statusSummary = formatChapterStatusSummary(topicLabel, group.stages.length, readyCount, singleStatus);

            if (withDoc.length === 0) {
              return (
                <li key={group.chapterTitle} className="lec empty !flex !items-center !p-3 !text-left">
                  <span className="doc">{ICONS.doc}</span>
                  <span className="body"><b className="sub">{group.chapterTitle}</b><span className="file">{statusSummary}</span></span>
                </li>
              );
            }

            const href = group.stages.length === 1 && withDoc.length === 1
              ? `/notes/${subjectId}/${withDoc[0].doc!.id}`
              : `/notes/${subjectId}/chapter?name=${encodeURIComponent(group.chapterTitle)}`;

            return (
              <li key={group.chapterTitle} className="lec items-center">
                <Link className="rowlink items-center" href={href}>
                  <span className="doc">{ICONS.doc}</span>
                  <span className="body">
                    <b>{group.chapterTitle}</b>
                    <span className="file">{statusSummary}</span>
                    {group.stages.length > 1 && (
                      <span className="sub mt-1 block text-xs leading-snug">
                        {group.stages.map(s => s.title).join(' · ')}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
