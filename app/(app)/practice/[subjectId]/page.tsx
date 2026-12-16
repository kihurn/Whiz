import { notFound } from 'next/navigation';
import { BackLink } from '@/components/back-link';
import { requireUser } from '@/lib/auth/server';
import { isUuid, loadDeck } from '@/lib/db';
import { shuffle } from '@/lib/selection';
import { DeckSession } from './deck-session';

export default async function DeckPage({ params }: { params: Promise<{ subjectId: string }> }) {
  const user = await requireUser();
  const { subjectId } = await params;
  const deck = isUuid(subjectId) ? await loadDeck(user.id, subjectId) : null;
  if (!deck) notFound();

  return (
    <main className="flex flex-1 flex-col gap-4 px-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-2.5">
        <BackLink href="/practice" label="Back to practice decks" />
        <h1 className="text-[1.2rem] leading-none">{deck.name}</h1>
      </div>
      {/* Shuffled here, not in the browser, so server and browser render the same first card. */}
      <DeckSession userId={user.id} chapters={deck.chapters} all={shuffle(deck.cards)} missed={deck.missed} />
    </main>
  );
}
