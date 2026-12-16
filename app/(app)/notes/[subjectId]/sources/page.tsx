import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { SourceList } from '@/components/source-list';
import { requireOwner } from '@/lib/auth/server';
import { mayGenerate } from '@/lib/core-client';
import { isUuid } from '@/lib/db';
import { exec } from '@/lib/jobs-server';
import { lectureStatus } from '@/lib/lecture-status';
import { subjectSources, usedBytes } from '@/lib/notes-db';
import { latestJobs } from '@/lib/notes-gen';
import { storageMeter } from '@/lib/notes-rules';

// Manage sources (owner only): storage and every lecture PDF of the subject.
export default async function ManageSources({ params }: { params: Promise<{ subjectId: string }> }) {
  const user = await requireOwner();
  const { subjectId } = await params;
  const data = isUuid(subjectId) ? await subjectSources(user.id, subjectId) : null;
  if (!data) notFound();
  const meter = storageMeter(await usedBytes(user.id));
  const [notes, questions] = await Promise.all([latestJobs(exec, user.id, 'notes'), latestJobs(exec, user.id, 'questions')]);
  const writer = mayGenerate(user.email); // off: no Resume or Retry
  const sources = data.sources.map(s => {
    const status = lectureStatus({
      read: s.reviewed && s.saved >= s.pages, ready: s.ready, flagged: s.flagged,
      notes: notes.find(j => j.documentId === s.id), questions: questions.find(j => j.documentId === s.id),
    });
    return { id: s.id, title: s.title, status: writer ? status : { text: status.text, busy: status.busy } };
  });
  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-2">
        <BackLink href={`/notes/${subjectId}`} label="Back to lecture notes" />
        <p className="sub min-w-0 flex-1 truncate text-sm">{data.name}</p>
      </div>
      <h1>Manage sources</h1>
      <SourceList subjectId={subjectId} sources={sources} meter={meter} />
    </main>
  );
}
