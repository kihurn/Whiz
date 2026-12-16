import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { RenameSubjectCard } from '@/components/rename-subject-card';
import { SourceList } from '@/components/source-list';
import { requireUser } from '@/lib/auth/server';
import { mayGenerate } from '@/lib/core-client';
import { isUuid } from '@/lib/db';
import { exec } from '@/lib/jobs-server';
import { lectureProgress, lectureStatus } from '@/lib/lecture-status';
import { subjectSources, usedBytes } from '@/lib/notes-db';
import { latestJobs } from '@/lib/notes-gen';
import { storageMeter } from '@/lib/notes-rules';

// Manage sources: storage, lecture PDFs, material imports, and delete controls for the shared subject.
export default async function ManageSources({ params }: { params: Promise<{ subjectId: string }> }) {
  const user = await requireUser();
  const { subjectId } = await params;
  const data = isUuid(subjectId) ? await subjectSources(subjectId) : null;
  if (!data) notFound();
  const meter = storageMeter(await usedBytes());
  const [notes, questions] = await Promise.all([latestJobs(exec, 'notes'), latestJobs(exec, 'questions')]);
  const writer = mayGenerate(user.email); // off: no Resume or Retry
  const sources = data.sources.map(s => {
    const nJob = notes.find(j => j.documentId === s.id);
    const qJob = questions.find(j => j.documentId === s.id);
    const status = lectureStatus({
      read: s.reviewed && s.saved >= s.pages, ready: s.ready, flagged: s.flagged,
      notes: nJob, questions: qJob,
    });
    const progress = lectureProgress({ notes: nJob, questions: qJob });
    return { id: s.id, title: s.title, status: writer ? status : { text: status.text, busy: status.busy }, progress };
  });
  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-2.5">
        <BackLink href={`/notes/${subjectId}`} label="Back to lecture notes" />
        <p className="sub min-w-0 flex-1 truncate font-(family-name:--font-display) text-[1.05rem] leading-[1.15] font-bold">{data.name}</p>
      </div>
      <h1>Manage sources</h1>
      <RenameSubjectCard subjectId={subjectId} initialName={data.name} />
      <SourceList subjectId={subjectId} subjectName={data.name} sources={sources} meter={meter} />
    </main>
  );
}