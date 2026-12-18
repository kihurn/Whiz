import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { ImportMaterials } from '@/components/import-materials';
import { requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { CLAUDE_IMPORT_PROMPT } from '@/lib/import-materials';
import { subjectSources } from '@/lib/notes-db';

export default async function ImportPage({ params }: Readonly<{ params: Promise<{ subjectId: string }> }>) {
  await requireUser();
  const { subjectId } = await params;
  const data = isUuid(subjectId) ? await subjectSources(subjectId) : null;
  if (!data) notFound();

  const lectures = data.sources.map(s => ({ id: s.id, title: s.title, pages: s.pages }));

  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-10">
      <div className="flex items-center gap-2.5">
        <BackLink href={`/notes/${subjectId}/sources`} label="Back to Manage sources" />
        <p className="sub min-w-0 flex-1 truncate font-(family-name:--font-display) text-[1.05rem] leading-[1.15] font-bold">{data.name}</p>
      </div>
      <h1>Add study material</h1>
      <ImportMaterials
        subjectId={subjectId}
        lectures={lectures}
        promptTemplate={CLAUDE_IMPORT_PROMPT}
      />
    </main>
  );
}
