'use client';

import { useEffect, useRef, useState } from 'react';
import { nextQueue } from '@/lib/train';
import { useStudyTime } from '../use-study-time';

type Card = { id: string; prompt: string; answer: string | null; explanation: string | null };

// Outside the component, so it focuses once, when the message appears.
const focusOnMount = (element: HTMLElement | null) => element?.focus();

export function Cards({ userId, cards }: { userId: string; cards: Card[] }) {
  const [roundId] = useState(() => crypto.randomUUID());
  const [{ queue, step }, setRound] = useState({ queue: cards, step: 0 });
  const [flipped, setFlipped] = useState(false);
  const face = useRef<HTMLButtonElement>(null);
  const card = queue[0];
  useStudyTime(userId, roundId, card ? step : null);

  // The answer buttons vanish with the old card, so hand focus to the new one.
  useEffect(() => {
    if (step > 0) face.current?.focus();
  }, [step]);

  if (!card) {
    return <p className="card p-6 text-center" tabIndex={-1} ref={focusOnMount}>{cards.length === 1 ? '1 card done.' : `All ${cards.length} cards done.`}</p>;
  }

  const move = (gotIt: boolean) => {
    setRound({ queue: nextQueue(queue, gotIt), step: step + 1 });
    setFlipped(false);
  };

  return (
    <>
      <p className="sub text-center text-sm">{queue.length === 1 ? '1 card' : `${queue.length} cards`} left</p>
      {/* The one announcement of each side. The button keeps a fixed name, so it is not read twice. */}
      <p className="sr-only" role="status">{flipped ? `Answer: ${card.answer ?? ''} ${card.explanation ?? ''}` : `Question: ${card.prompt}`}</p>
      <button ref={face} type="button" className="card flashcard" aria-label="Flip card" onClick={() => setFlipped(!flipped)}>
        {/* Keyed so each new side plays the turn. */}
        <span key={`${step}-${flipped}`}>
          <span className="sub block text-xs font-bold uppercase">{flipped ? 'Answer' : 'Question'}</span>
          <span className="mt-3 block font-[family-name:var(--font-display)] text-xl font-extrabold whitespace-pre-line">{flipped ? card.answer : card.prompt}</span>
          {flipped && card.explanation && <span className="sub mt-3 block text-sm">{card.explanation}</span>}
        </span>
        <span className="sub text-sm">{flipped ? 'Tap to see the question' : 'Tap to flip'}</span>
      </button>
      <div className={`flex gap-3${flipped ? '' : ' invisible'}`}>
        <button type="button" className="btn" onClick={() => move(false)}>Again</button>
        <button type="button" className="btn primary" onClick={() => move(true)}>Got it</button>
      </div>
    </>
  );
}
