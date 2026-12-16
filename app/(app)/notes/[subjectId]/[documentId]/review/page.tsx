import { notFound } from 'next/navigation';
import { ReviewView } from '@/components/review-view';
import { requireOwner } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { listFigures } from '@/lib/figures-db';
import { exec } from '@/lib/jobs-server';
import { repeatedLines } from '@/lib/note-quality';
import { documentWithPages } from '@/lib/notes-db';
import { isFlagged } from '@/lib/notes-read';
import { whyFlagged } from '@/lib/notes-view';

// Check pages (owner only): every page's picture beside its text. Linked only while some page needs a look.
export default async function ReviewPage({ params, searchParams }: { params: Promise<{ subjectId: string; documentId: string }>; searchParams: Promise<{ page?: string | string[] }> }) {
  const user = await requireOwner();
  const { subjectId, documentId } = await params;
  const { page } = await searchParams;
  const doc = isUuid(documentId) ? await documentWithPages(user.id, documentId) : null;
  if (!doc || doc.subjectId !== subjectId) notFound();
  const saved = new Map(doc.saved.map(p => [p.pageNo, p]));
  const boilerplate = repeatedLines(doc.saved.map(p => p.text));
  const rows = Array.from({ length: doc.pages }, (_, i) => {
    const p = saved.get(i + 1) ?? { pageNo: i + 1, text: '', source: 'layer' as const, quality: 0, kind: 'clean' as const, links: [] };
    return { ...p, why: whyFlagged(p.text, boilerplate) };
  });
  const first = rows.find(r => (r.source === 'layer' || r.source === 'ocr') && isFlagged(r.quality))?.pageNo;
  const start = Math.min(doc.pages, Math.max(1, Number(Array.isArray(page) ? page[0] : page) || first || 1));
  return <ReviewView doc={{ id: doc.id, title: doc.title, pages: doc.pages, subjectId }} rows={rows} figures={await listFigures(exec, user.id, doc.id)} start={start} />;
}
