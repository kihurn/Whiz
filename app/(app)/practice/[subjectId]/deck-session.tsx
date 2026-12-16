'use client';

import { useMemo, useState } from 'react';
import type { DeckCard } from '@/lib/db';
import { Cards } from '../../train/cards';

export function DeckSession({
  userId,
  chapters,
  all,
  missed,
}: {
  userId: string;
  chapters: string[];
  all: DeckCard[];
  missed: DeckCard[];
}) {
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
        <div className="flex gap-2" role="group" aria-label="Card filter">
          {pills.map(([key, name]) => (
            <button key={key} type="button" className="pill" aria-pressed={mode === key} onClick={() => setMode(key)}>
              {name}
            </button>
          ))}
        </div>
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
        mode === 'all' ? (
          <p className="card sub p-6 text-center">
            {selectedChapter === 'all' ? 'No cards here yet' : `No flashcards in "${selectedChapter}" yet`}
          </p>
        ) : (
          <div className="card flex flex-col items-center gap-3 px-5 py-7 text-center">
            <b className="font-(family-name:--font-display) text-[1.05rem]">Nothing missed right now</b>
            <p className="sub text-sm">Questions you miss in a lesson or test wait here until you get them right.</p>
            {all.length > 0 && (
              <button type="button" className="btn primary" onClick={() => setMode('all')}>
                Shuffle all cards
              </button>
            )}
          </div>
        )
      ) : (
        <Cards key={`${mode}:${selectedChapter}`} userId={userId} cards={cards} />
      )}
    </>
  );
}
