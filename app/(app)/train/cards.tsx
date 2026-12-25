'use client';

import { useEffect, useRef, useState } from 'react';
import { useKeys } from '@/components/use-keys';
import { playSound } from '@/lib/sound';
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

  const handleFlip = () => {
    const next = !flipped;
    playSound(next ? 'flip-back' : 'flip-front');
    setFlipped(next);
  };

  const move = (gotIt: boolean) => {
    playSound(gotIt ? 'correct' : 'wrong');
    setRound({ queue: nextQueue(queue, gotIt), step: step + 1 });
    setFlipped(false);
  };

  useKeys(e => {
    if (!card) return;
    if (e.key === ' ') { e.preventDefault(); handleFlip(); }
    else if (flipped && e.key === 'ArrowLeft') move(false);
    else if (flipped && e.key === 'ArrowRight') move(true);
  });

  if (!card) {
    return <p className="card p-6 text-center" tabIndex={-1} ref={focusOnMount}>{cards.length === 1 ? '1 card done.' : `All ${cards.length} cards done.`}</p>;
  }

  return (
    <>
      <div>
        <p className="sub text-center text-sm">{queue.length === 1 ? '1 card' : `${queue.length} cards`} left</p>
        <div className="progress" role="progressbar" aria-label="Cards done" aria-valuemin={0} aria-valuemax={cards.length} aria-valuenow={cards.length - queue.length}>
          <i style={{ width: `${((cards.length - queue.length) / cards.length) * 100}%` }} />
        </div>
      </div>
      {/* The one announcement of each side. The button keeps a fixed name, so it is not read twice. */}
      <p className="sr-only" role="status">{flipped ? `Answer: ${card.answer ?? ''} ${card.explanation ?? ''}` : `Question: ${card.prompt}`}</p>
      {/* Cards still to come peek out from under this one. */}
      <div className="deck" data-deck={Math.min(queue.length - 1, 2)}>
        {/* Keyed per card, so the next one arrives face up instead of turning back and showing its answer on the way. */}
        <button key={step} ref={face} type="button" className={`flashcard${flipped ? ' flipped' : ''}`} aria-label="Flip card" onClick={handleFlip}>
          <span className="flipper">
            <span className="face side-q" aria-hidden="true">
              <span className="tag question">Question</span>
              <span className="my-auto block py-5 font-[family-name:var(--font-display)] text-xl font-extrabold whitespace-pre-line">{card.prompt}</span>
              <span className="sub text-sm">Flip to see the answer</span>
            </span>
            <span className="face side-a" aria-hidden="true">
              <span className="tag answer">Answer</span>
              <span className="my-auto block py-5">
                <span className="block font-[family-name:var(--font-display)] text-xl font-extrabold whitespace-pre-line">{card.answer}</span>
                {card.explanation && <span className="sub mt-3 block text-sm">{card.explanation}</span>}
              </span>
              <span className="sub text-sm">Flip to see the question</span>
            </span>
          </span>
        </button>
      </div>
      <div className={`flex gap-3${flipped ? '' : ' invisible'}`}>
        <button type="button" className="btn big" onClick={() => move(false)}>Missed it</button>
        <button type="button" className="btn primary big" onClick={() => move(true)}>Got it</button>
      </div>
      <p className="keyhint sub text-center text-sm"><kbd className="keycap">Space</kbd> flip <kbd className="keycap">←</kbd> missed it <kbd className="keycap">→</kbd> got it</p>
    </>
  );
}