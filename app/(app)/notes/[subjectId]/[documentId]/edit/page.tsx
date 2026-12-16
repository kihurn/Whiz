import { notFound } from 'next/navigation';
import { NotesEditor } from '@/components/notes-editor';
import { requireOwner } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { listFigures } from '@/lib/figures-db';
import { exec } from '@/lib/jobs-server';
import { documentWithPages } from '@/lib/notes-db';
import { loadNotes } from '@/lib/notes-sections';
import { attachFigures } from '@/lib/notes-view';
import { findSection, listQuestions } from '@/lib/question-edit';

// Owner only: optional small fixes to the live notes, pictures and questions.
export default async function EditPage({ params }: { params: Promise<{ subjectId: string; documentId: string }> }) {
  const user = await requireOwner();
  const { subjectId, documentId } = await params;
  const doc = isUuid(documentId) ? await documentWithPages(user.id, documentId) : null;
  if (!doc || doc.subjectId !== subjectId) notFound();
  const sections = attachFigures(await loadNotes(exec, user.id, doc.id), await listFigures(exec, user.id, doc.id));
  const questions = await listQuestions(exec, user.id, doc.id);
  const under = new Map(questions.map(q => [q.id, findSection(sections, q.sourceRef)?.id]));
  return (
    <NotesEditor doc={{ id: doc.id, title: doc.title, subjectId }}
      sections={sections.map(s => ({ ...s, questions: questions.filter(q => under.get(q.id) === s.id) }))}
      others={questions.filter(q => !under.get(q.id))} />
  );
}
