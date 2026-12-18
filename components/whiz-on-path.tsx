'use client';

import { useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { plantChange } from './plant-motion';
import { WhizMascot, type WhizPose, type WhizProp } from './whiz-mascot';
import styles from './whiz-on-path.module.css';
import { CLEAR_EVENT, clearNoteKey, lookBefore, noteExpired, planVisit, type PathSnapshot } from './whiz-visit';

const SIZE = 72;
const OVERHANG = 16; // matches .perch: how far Whiz leans out towards the plant
const HOP_MS = 900;

const lookKey = (plant: PathSnapshot['plants'][number]) => `${plant.id}:${plant.state}:${plant.clears}:${plant.tier}`;

// The looks before the clears the quiz has saved and this path has not shown yet. Expired notes are dropped,
// and so are those of a change that already played here.
function clearNotes(today: PathSnapshot, played: Set<string>) {
  try {
    return today.plants.flatMap(plant => {
      const key = clearNoteKey(plant.id);
      const note = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (!note) return [];
      if (noteExpired(note, Date.now()) || played.has(lookKey(plant))) { localStorage.removeItem(key); return []; }
      return [lookBefore(plant.id, note)];
    });
  } catch { return []; }
}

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
  const latest = useRef(snapshot);
  // Plants whose change has played here, so a note that arrives after it does not play it twice.
  const played = useRef(new Set<string>());
  const [late, setLate] = useState(0);
  const [greetTick, setGreetTick] = useState(0);

  // The save can land after this path rendered (Done tapped early, or saved offline and synced later).
  useEffect(() => { latest.current = snapshot; }, [snapshot]);
  useEffect(() => {
    const onNote = () => { if (clearNotes(JSON.parse(latest.current), played.current).length) setLate(n => n + 1); };
    window.addEventListener(CLEAR_EVENT, onNote);
    return () => window.removeEventListener(CLEAR_EVENT, onNote);
  }, []);

  useEffect(() => {
    const el = perch.current!;
    const key = `whiz-plants:${pathId}`;
    const today: PathSnapshot = JSON.parse(snapshot);
    // A clear the quiz has saved but this path has not shown yet. It does not need the last visit, which a new tab lacks.
    const notes = clearNotes(today, played.current);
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
      // Shown now. A note whose plant has not changed here yet stays for when it does.
      for (const step of [...(water ? [water] : []), ...grown]) {
        played.current.add(lookKey(step.to));
        try { localStorage.removeItem(clearNoteKey(step.to.id)); } catch {}
      }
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
    void play();

    const stop = () => {
      live = false;
      el.style.transform = '';
      for (const thing of [...changing, ...moves]) thing.cancel();
    };
    skip.current = () => { stop(); setAct(undefined); };
    return stop;
  }, [pathId, snapshot, still, late]);

  const handleActivate = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    event.preventDefault();
    event.stopPropagation();
    skip.current?.();
    setGreetTick(n => n + 1);
  };

  return (
    // The card is a link. Tapping Whiz greets him, and ends whatever is playing, instead of opening the stage.
    <div
      ref={perch}
      role="button"
      tabIndex={0}
      aria-label="Greet Whiz"
      className={styles.perch}
      data-flip={flip ? '' : undefined}
      onClick={handleActivate}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') handleActivate(event);
      }}
    >
      <div ref={hopper} className={styles.hopper}>
        <WhizMascot size={SIZE} interactive={false} greetTick={greetTick} {...(act ?? { pose: 'cheerful', prop })} />
      </div>
    </div>
  );
}
