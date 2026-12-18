'use client';

import { useMemo, useState } from 'react';
import type { DeckCard } from '@/lib/db';
import { Cards } from '../../train/cards';

function EmptyDeckState({
  mode,
  selectedChapter,
  hasAllCards,
  onShowAll,
}: Readonly<{
  mode: 'all' | 'missed';
  selectedChapter: string;
  hasAllCards: boolean;
  onShowAll: () => void;
}>) {
  if (mode === 'all') {
    return (
      <p className="card sub p-6 text-center">
        {selectedChapter === 'all' ? 'No cards here yet' : `No flashcards in "${selectedChapter}" yet`}
      </p>
    );
  }
  return (
    <div className="card flex flex-col items-center gap-3 px-5 py-7 text-center">
      <b className="font-(family-name:--font-display) text-[1.05rem]">Nothing missed right now</b>
      <p className="sub text-sm">Questions you miss in a lesson or test wait here until you get them right.</p>
      {hasAllCards && (
        <button type="button" className="btn primary" onClick={onShowAll}>
          Shuffle all cards
        </button>
      )}
    </div>
  );
}

export function DeckSession({
  userId,
  chapters,
  all,
  missed,
}: Readonly<{
  userId: string;
  chapters: string[];
  all: DeckCard[];
  missed: DeckCard[];
}>) {
  const [mode, setMode] = useState<'all' | 'missed'>('all');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');

  const source = mode === 'all' ? all : missed;
  const cards = useMemo(() => {
    if (selectedChapter === 'all') return source;
    return source.filter(c => c.chapterTitle === selectedChapter);
  }, [source, selectedChapter]);

  const missedFilteredCount = useMemo(() => {
    if (selectedChapter === 'all') return missed.length;
    return missed.filter(c => c.chapterTitle === selectedChapter).length;
  }, [missed, selectedChapter]);

  const pills = [
    ['all', 'All cards'],
    ['missed', `Due / Missed (${missedFilteredCount})`],
  ] as const;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <fieldset className="m-0 flex gap-2 border-0 p-0" aria-label="Card filter">
          {pills.map(([key, name]) => (
            <button key={key} type="button" className="pill" aria-pressed={mode === key} onClick={() => setMode(key)}>
              {name}
            </button>
          ))}
        </fieldset>
        {chapters.length > 0 && (
          <select
            aria-label="Filter by chapter"
            className="min-h-11 max-w-full flex-1 rounded-xl border-2 border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-bold text-[var(--ink-primary)]"
            value={selectedChapter}
            onChange={e => setSelectedChapter(e.target.value)}
          >
            <option value="all">All chapters (shuffled)</option>
            {chapters.map(ch => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>
        )}
      </div>

      {cards.length === 0 ? (
        <EmptyDeckState
          mode={mode}
          selectedChapter={selectedChapter}
          hasAllCards={all.length > 0}
          onShowAll={() => setMode('all')}
        />
      ) : (
        <Cards key={`${mode}:${selectedChapter}`} userId={userId} cards={cards} />
      )}
    </>
  );
}
