import { notFound } from 'next/navigation';
import { QuestionReview } from '@/components/question-review';
import { requireOwner } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { exec } from '@/lib/jobs-server';
import { documentWithPages } from '@/lib/notes-db';
import { findSection, reviewItems } from '@/lib/question-review';

// The draft questions and flashcards of a lecture (owner only): approve, edit or reject each one.
export default async function QuestionsPage({ params }: { params: Promise<{ subjectId: string; documentId: string }> }) {
  const user = await requireOwner();
  const { subjectId, documentId } = await params;
  const doc = isUuid(documentId) ? await documentWithPages(user.id, documentId) : null;
  if (!doc || doc.subjectId !== subjectId) notFound();
  const { questions, sections } = await reviewItems(exec, user.id, doc.id);
  return (
    <QuestionReview doc={{ id: doc.id, title: doc.title, subjectId }}
      items={questions.map(question => ({ question, section: findSection(sections, question.sourceRef) }))} />
  );
}
