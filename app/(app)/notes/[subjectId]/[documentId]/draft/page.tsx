import { notFound } from 'next/navigation';
import { DraftEditor } from '@/components/draft-editor';
import { requireOwner } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { listFigures } from '@/lib/figures-db';
import { exec } from '@/lib/jobs-server';
import { documentWithPages } from '@/lib/notes-db';
import { draftNotes } from '@/lib/notes-draft';
import { attachFigures } from '@/lib/notes-view';

// The draft notes of a lecture (owner only): fix the wording, choose the pictures, approve.
export default async function DraftPage({ params }: { params: Promise<{ subjectId: string; documentId: string }> }) {
  const user = await requireOwner();
  const { subjectId, documentId } = await params;
  const doc = isUuid(documentId) ? await documentWithPages(user.id, documentId) : null;
  if (!doc || doc.subjectId !== subjectId) notFound();
  const draft = await draftNotes(exec, user.id, doc.id);
  const sections = attachFigures(draft.sections, await listFigures(exec, user.id, doc.id));
  return <DraftEditor doc={{ id: doc.id, title: doc.title, subjectId }} job={draft.job} approved={draft.approved} sections={sections} />;
}
