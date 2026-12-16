import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { SourceList } from '@/components/source-list';
import { requireOwner } from '@/lib/auth/server';
import { mayGenerate } from '@/lib/core-client';
import { isUuid } from '@/lib/db';
import { exec } from '@/lib/jobs-server';
import { subjectSources, usedBytes } from '@/lib/notes-db';
import { latestJobs } from '@/lib/notes-gen';
import { storageMeter } from '@/lib/notes-rules';

// Manage sources (owner only): storage, every lecture PDF of the subject, review and delete.
export default async function ManageSources({ params }: { params: Promise<{ subjectId: string }> }) {
  const user = await requireOwner();
  const { subjectId } = await params;
  const data = isUuid(subjectId) ? await subjectSources(user.id, subjectId) : null;
  if (!data) notFound();
  const meter = storageMeter(await usedBytes(user.id));
  const on = mayGenerate(user.email); // null jobs: the writer is off
  const jobs = on ? await latestJobs(exec, user.id, 'notes') : null;
  const questionJobs = on ? await latestJobs(exec, user.id, 'questions') : null;
  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-2">
        <BackLink href={`/notes/${subjectId}`} label="Back to lecture notes" />
        <p className="sub min-w-0 flex-1 truncate text-sm">{data.name}</p>
      </div>
      <div>
        <h1>Manage sources</h1>
        <p className="sub text-sm">Your lecture PDFs, their notes, and storage.</p>
      </div>
      <SourceList subjectId={subjectId} sources={data.sources} meter={meter} jobs={jobs} questionJobs={questionJobs} />
    </main>
  );
}
