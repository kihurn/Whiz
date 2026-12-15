'use client';

import { useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { plantChange } from './plant-motion';
import { WhizMascot, type WhizPose, type WhizProp } from './whiz-mascot';
import styles from './whiz-on-path.module.css';
import { clearNoteKey, lookBefore, planVisit, type PathSnapshot } from './whiz-visit';

const SIZE = 72;
const OVERHANG = 16; // matches .perch: how far Whiz leans out towards the plant
const HOP_MS = 900;

/**
 * Whiz on the card of the next stage. Render it inside that card, which must be `position: relative`.
 * Every row needs `data-stage`. When the path changed since the last visit, Whiz waters a thirsty
 * plant or cheers for one that grew, then hops over. Tapping him skips to the end.
 * Every stage clear plays once: the wand sweeps over the plant, the plant changes, Whiz hops, then he settles.
 */
export function WhizOnPath({ pathId, flip, prop = 'wand', at, plants }: PathSnapshot & { pathId: string; flip: boolean; prop?: WhizProp }) {
  const still = useReducedMotion() ?? false;
  const perch = useRef<HTMLDivElement>(null);
  const hopper = useRef<HTMLDivElement>(null);
  const skip = useRef<() => void>(undefined);
  const [act, setAct] = useState<{ pose: WhizPose; prop: WhizProp; plantSide: 'left' | 'right' }>();
  const snapshot = JSON.stringify({ at, plants });

  useEffect(() => {
    const el = perch.current!;
    const key = `whiz-plants:${pathId}`;
    const today: PathSnapshot = JSON.parse(snapshot);
    // A clear the quiz has saved but this path has not shown yet. It does not need the last visit, which a new tab lacks.
    const notes = (() => {
      try {
        return today.plants.flatMap(plant => {
          const note = JSON.parse(localStorage.getItem(clearNoteKey(plant.id)) ?? 'null');
          return note ? [lookBefore(plant.id, note)] : [];
        });
      } catch { return []; }
    })();
    const { water, grown, from } = planVisit(JSON.parse(sessionStorage.getItem(key) ?? 'null'), today, notes);
    const row = (id?: string) => id ? document.querySelector<HTMLElement>(`[data-stage="${CSS.escape(id)}"]`) : null;
    const start = row(from);
    const side = row(from ?? today.at)?.classList.contains('flip') ? 'right' : 'left';
    const change = (step: typeof grown[number]) => {
      const plant = row(step.to.id)?.querySelector<HTMLElement>('.plant');
      return plant ? [plantChange(plant, step.from, step.to)] : [];
    };
    // All show the old plants at once, so nothing gives the change away early.
    const changing = still ? [] : [...(water ? [water] : []), ...grown].flatMap(change);
    const moves: Animation[] = [];
    let live = true;
    const wait = (ms: number) => new Promise(done => setTimeout(done, ms));

    async function play() {
      let dx = 0;
      let dy = 0;
      if (start && !still) {
        const card = start.querySelector('.label')!.getBoundingClientRect();
        const here = el.getBoundingClientRect();
        dx = (start.classList.contains('flip') ? card.right + OVERHANG - SIZE : card.left - OVERHANG) - here.left;
        dy = card.top - el.parentElement!.getBoundingClientRect().top;
        el.style.transform = `translate(${dx}px, ${dy}px)`;
      }
      el.style.opacity = '1';
      // A short pause lets the eye find Whiz. Saving after it also keeps a double mount in development honest.
      await wait(450);
      if (!live) return;
      sessionStorage.setItem(key, snapshot);
      try { for (const note of notes) localStorage.removeItem(clearNoteKey(note.id)); } catch {} // shown now
      setAct(undefined); // in case the path changed again mid-play
      if (still) return;

      if (changing.length) {
        (start ?? el).scrollIntoView({ block: 'center', behavior: 'smooth' });
        setAct({ pose: 'reviving', prop: 'wand', plantSide: side }); // the sweep, glow and sparkles end on the plant
        await wait(1900);
        if (!live) return;
        await Promise.all(changing.map(plant => plant.play()));
        if (!live) return;
        setAct({ pose: 'celebrating', prop: 'wand', plantSide: side });
        await wait(1700); // two hops
        if (!live) return;
        setAct(undefined);
      }

      if (dx || dy) {
        const lean = Math.sign(-dx) * 8;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        moves.push(el.animate({ transform: [`translate(${dx}px, ${dy}px)`, 'none'] }, { duration: HOP_MS * 0.7, delay: HOP_MS * 0.15, easing: 'cubic-bezier(.45, .1, .55, .9)', fill: 'backwards' }));
        el.style.transform = '';
        // Crouch, arc, land with a squash.
        moves.push(hopper.current!.animate([
          { transform: 'none', easing: 'ease-out' },
          { transform: 'scale(1.1, .86)', offset: 0.15, easing: 'cubic-bezier(.2, .7, .4, 1)' },
          { transform: `translateY(-64px) rotate(${lean}deg) scale(.96, 1.05)`, offset: 0.5, easing: 'cubic-bezier(.6, 0, .8, .3)' },
          { transform: 'scale(1.14, .82)', offset: 0.85, easing: 'ease-out' },
          { transform: 'none' },
        ], { duration: HOP_MS }));
      }
    }
    play();

    const stop = () => {
      live = false;
      el.style.transform = '';
      for (const thing of [...changing, ...moves]) thing.cancel();
    };
    skip.current = () => { stop(); setAct(undefined); };
    return stop;
  }, [pathId, snapshot, still]);

  return (
    // The card is a link. Tapping Whiz greets him, and ends whatever is playing, instead of opening the stage.
    <div ref={perch} className={styles.perch} data-flip={flip ? '' : undefined} onClick={event => { event.preventDefault(); event.stopPropagation(); skip.current?.(); }}>
      <div ref={hopper} className={styles.hopper}>
        <WhizMascot size={SIZE} {...(act ?? { pose: 'cheerful', prop })} />
      </div>
    </div>
  );
}
