import { requireUser } from '@/lib/auth/server';
import { isUuid, loadCards } from '@/lib/db';
import { shuffle } from '@/lib/selection';
import { BackLink } from '@/components/back-link';
import { Cards } from './cards';

export default async function TrainPage({ searchParams }: { searchParams: Promise<{ chapters?: string | string[] }> }) {
  const user = await requireUser();
  const { chapters } = await searchParams;
  const ids = typeof chapters === 'string' ? [...new Set(chapters.split(',').filter(isUuid))] : [];
  const { subjectId, cards } = ids.length ? await loadCards(user.id, ids) : { subjectId: null, cards: [] };

  return (
    <main className="flex flex-1 flex-col gap-5 px-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-2.5">
        <BackLink href={subjectId ? `/path/${subjectId}` : '/'} label="Back to path" />
        <h1 className="flex-1 text-[1.15rem] leading-none">Training</h1>
      </div>
      {cards.length
        // Shuffled here, not in the client, so server and browser render the same first card.
        ? <Cards key={ids.join()} userId={user.id} cards={shuffle(cards)} />
        : <p className="card sub p-6 text-center">No cards here yet</p>}
    </main>
  );
}
