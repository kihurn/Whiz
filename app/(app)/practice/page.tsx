import Link from 'next/link';
import { requireUser } from '@/lib/auth/server';
import { loadDecks } from '@/lib/db';

// One deck per subject. Cards are never mixed between subjects.
export default async function Practice() {
  const user = await requireUser();
  const decks = await loadDecks(user.id);

  return (
    <main className="desk-wide flex flex-1 flex-col gap-4 px-4 pt-[calc(16px+env(safe-area-inset-top))] pb-6">
      <div>
        <h1 className="text-[1.3rem]">Practice decks</h1>
        <p className="sub text-sm">One deck for each subject. Cards are never mixed between subjects.</p>
      </div>
      {decks.length === 0 && (
        <div className="card px-5 py-7 text-center">
          <b className="block font-(family-name:--font-display) text-[1.05rem]">No cards here yet</b>
          <p className="sub text-sm">Add a subject and its cards will show up in its deck.</p>
        </div>
      )}
      <ul className="desk-grid flex flex-col gap-4">
        {decks.map(d => (
          <li key={d.id} className="deck-row">
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
              <b className="font-(family-name:--font-display) text-[1.1rem] leading-snug">{d.name}</b>
              <span className="sub text-sm">{d.cards === 1 ? '1 card' : `${d.cards} cards`}</span>
              {d.missed > 0
                ? <span className="badge amber">{d.missed} missed</span>
                : <span className="badge">Up to date</span>}
            </div>
            <Link href={`/practice/${d.id}`} className="btn primary shuffle" aria-label={`Shuffle ${d.name}, ${d.cards === 1 ? '1 card' : `${d.cards} cards`}`}>
              <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M2.5 6h3c4 0 4.5 8 8.5 8h3M2.5 14h3c1.5 0 2.6-1 3.4-2.3M17.5 6h-3c-1.5 0-2.6 1-3.4 2.3M15.5 3.5L18 6l-2.5 2.5M15.5 11.5L18 14l-2.5 2.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
              Shuffle
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
