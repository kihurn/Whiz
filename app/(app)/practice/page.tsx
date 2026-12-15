import { cookies } from 'next/headers';
import Link from 'next/link';
import { SUBJECT_COOKIE } from '@/components/remember-subject';
import { requireUser } from '@/lib/auth/server';
import { isUuid, listSubjects, loadCards, loadPath } from '@/lib/db';
import { shuffle } from '@/lib/selection';
import { Cards } from '../train/cards';

// Flashcards from every stage of the learner's current subject: the one they last opened,
// else the first. The cookie is only trusted if loadPath says the subject is theirs.
export default async function Practice() {
  const user = await requireUser();
  const saved = (await cookies()).get(SUBJECT_COOKIE)?.value;
  const subjects = await listSubjects(user.id);
  const id = (isUuid(saved) && subjects.find(s => s.id === saved)?.id) || subjects[0]?.id;
  const path = id ? await loadPath(user.id, id) : null;
  const ids = path?.chapters.map(c => c.id) ?? [];
  const { cards } = ids.length ? await loadCards(user.id, ids) : { cards: [] };

  return (
    <main className="flex flex-1 flex-col gap-5 px-4 pt-[calc(16px+env(safe-area-inset-top))] pb-6">
      <div>
        <h1 className="text-[1.15rem]">Practice</h1>
        {path && <p className="sub text-sm">{path.name} · <Link href="/" className="underline">change subject</Link></p>}
      </div>
      {cards.length
        ? <Cards key={ids.join()} userId={user.id} cards={shuffle(cards)} />
        : <p className="card sub p-6 text-center">No cards here yet</p>}
    </main>
  );
}
