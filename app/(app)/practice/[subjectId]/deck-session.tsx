'use client';

import { useState } from 'react';
import { Cards } from '../../train/cards';

type Card = { id: string; prompt: string; answer: string | null; explanation: string | null };

export function DeckSession({ userId, all, missed }: { userId: string; all: Card[]; missed: Card[] }) {
  const [mode, setMode] = useState<'all' | 'missed'>('all');
  const cards = mode === 'all' ? all : missed;
  const pills = [['all', 'All cards (shuffled)'], ['missed', `Missed (${missed.length})`]] as const;

  return (
    <>
      <div className="flex gap-2" role="group" aria-label="Which cards">
        {pills.map(([key, name]) => (
          <button key={key} type="button" className="pill" aria-pressed={mode === key} onClick={() => setMode(key)}>{name}</button>
        ))}
      </div>
      {cards.length === 0
        ? mode === 'all'
          ? <p className="card sub p-6 text-center">No cards here yet</p>
          : (
            <div className="card flex flex-col items-center gap-3 px-5 py-7 text-center">
              <b className="font-(family-name:--font-display) text-[1.05rem]">Nothing missed right now</b>
              <p className="sub text-sm">Questions you miss in a lesson wait here until you get them right.</p>
              {all.length > 0 && <button type="button" className="btn primary" onClick={() => setMode('all')}>Shuffle all cards</button>}
            </div>
          )
        : <Cards key={mode} userId={userId} cards={cards} />}
    </>
  );
}
