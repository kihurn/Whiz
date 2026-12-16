import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { ICONS, Seed } from '@/components/notes-icons';
import { isOwner, requireUser } from '@/lib/auth/server';
import { isUuid } from '@/lib/db';
import { subjectStages } from '@/lib/notes-db';
import { docStatus } from '@/lib/notes-view';

// The learner's Lecture notes: one row per stage with its lecture and whether the notes are ready.
export default async function LectureNotes({ params }: { params: Promise<{ subjectId: string }> }) {
  const user = await requireUser();
  const { subjectId } = await params;
  const data = isUuid(subjectId) ? await subjectStages(user.id, subjectId) : null;
  if (!data) notFound();
  const owner = isOwner(user.email);

  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-2">
        <BackLink href={`/path/${subjectId}`} label={`Back to ${data.name}`} />
        <p className="sub min-w-0 flex-1 truncate text-sm">{data.name}</p>
        {owner && <Link className="btn small" href={`/notes/${subjectId}/sources`}>Manage sources</Link>}
      </div>
      <h1>Lecture notes</h1>
      {data.stages.length === 0 ? (
        <div className="lec empty">
          <Seed />
          <b className="font-[family-name:var(--font-display)] text-[1.05rem] font-extrabold">No lectures yet</b>
          <p className="sub mt-1 text-sm">Add a lecture PDF for each stage and your notes will appear here. Tap the green + below, then Add lecture PDF.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {data.stages.map(({ chapterId, title, doc }) => {
            const status = doc ? docStatus(doc) : null;
            if (!doc) {
              return (
                <li key={chapterId} className="lec empty !flex !items-center !p-3 !text-left">
                  <span className="doc">{ICONS.doc}</span>
                  <span className="body"><b className="sub">{title}</b><span className="file">No notes yet</span></span>
                </li>
              );
            }
            if (status === 'unread') {
              return (
                <li key={chapterId} className="lec items-center">
                  <span className="doc">{ICONS.doc}</span>
                  <span className="body"><b>{title}</b><span className="file">Notes coming soon</span><span className="state"><span className="chip dots">Getting ready</span></span></span>
                </li>
              );
            }
            return (
              <li key={chapterId} className="lec items-center">
                <Link className="rowlink" href={`/notes/${subjectId}/${doc.id}`}>
                  <span className="doc">{ICONS.doc}</span>
                  <span className="body"><b>{title}</b><span className="file">{doc.pages} {doc.pages === 1 ? 'page' : 'pages'} · {doc.ready ? 'Notes ready' : 'Notes being prepared'}</span></span>
                </Link>
                {owner && status === 'review' && (
                  <Link className="chipbtn inline-flex items-center" href={`/notes/${subjectId}/sources`} aria-label={`${title}: needs review. Open manage sources`}>
                    <span className="chip check">{ICONS.look}Needs review</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
