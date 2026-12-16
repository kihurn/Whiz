import { notFound } from 'next/navigation';
import { NotesView } from '@/components/notes-view';
import { isOwner, requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { documentWithPages } from '@/lib/notes-db';
import { pageTitles } from '@/lib/notes-view';

// The Notes screen: the original pages, each with its picture and reviewed text.
export default async function NotesPage({ params, searchParams }: { params: Promise<{ subjectId: string; documentId: string }>; searchParams: Promise<{ page?: string | string[] }> }) {
  const user = await requireUser();
  const { subjectId, documentId } = await params;
  const { page } = await searchParams;
  const doc = isUuid(documentId) ? await documentWithPages(user.id, documentId) : null;
  if (!doc || doc.subjectId !== subjectId) notFound();
  const text = new Map(doc.saved.map(p => [p.pageNo, p.text]));
  const links = new Map(doc.saved.map(p => [p.pageNo, p.links]));
  const texts = Array.from({ length: doc.pages }, (_, i) => text.get(i + 1) ?? '');
  const titles = pageTitles(texts);
  const pages = texts.map((t, i) => ({ pageNo: i + 1, title: titles[i], text: t, read: text.has(i + 1), links: links.get(i + 1) ?? [] }));
  return <NotesView doc={{ id: doc.id, title: doc.title, subjectId, reviewed: doc.reviewed, hasText: doc.saved.length > 0 }} pages={pages} owner={isOwner(user.email)} startPage={Number(Array.isArray(page) ? page[0] : page) || 0} />;
}
