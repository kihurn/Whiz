'use client';

import { useAnimate, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import styles from './whiz-mascot.module.css';
import { WHIZ_RIG } from './whiz-rig';

export type WhizPose = 'cheerful' | 'reviving' | 'celebrating' | 'encouraging' | 'thinking';
export type WhizProp = 'wand' | 'wateringCan' | 'book' | 'magnifier' | 'star' | 'mug';
type Emote = 'greet' | 'wave' | 'flick' | 'tilt' | 'nod' | 'sip' | 'inspect';

// Small moves Whiz makes unprompted. The other poses already keep busy.
const FIDGETS: Partial<Record<WhizPose, Emote[]>> = { cheerful: ['wave', 'flick', 'tilt', 'sip'], encouraging: ['nod', 'wave', 'flick', 'inspect'] };
// Anything that could spill, or needs both paws, only gets head moves.
const HEAD_ONLY: WhizProp[] = ['wateringCan', 'mug', 'book'];
const NEEDS: Partial<Record<Emote, WhizProp>> = { flick: 'wand', sip: 'mug', inspect: 'magnifier' };
const allowed = (prop: WhizProp, move: Emote) =>
  NEEDS[move] ? NEEDS[move] === prop : move !== 'wave' || !HEAD_ONLY.includes(prop);
const EMOTE_MS = 2400; // just over the longest emote in the stylesheet

type Props = {
  pose: WhizPose;
  size: number;
  /** What Whiz holds. */
  prop?: WhizProp;
  /** Where the plant stands, seen on screen. Only `reviving` aims at it, so only that pose mirrors. */
  plantSide?: 'left' | 'right';
  className?: string;
};

export function WhizMascot({ pose, size, prop: asked = 'wand', plantSide = 'right', className = '' }: Props) {
  // Thinking needs a free paw, which the book does not leave.
  const prop = pose === 'thinking' && asked === 'book' ? 'wand' : asked;
  const still = useReducedMotion() ?? false;
  const [scope, animate] = useAnimate();
  const [emote, setEmote] = useState<Emote>();

  useEffect(() => {
    const moves = FIDGETS[pose]?.filter((move) => allowed(prop, move));
    if (!moves?.length || still) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        setEmote(moves[Math.floor(Math.random() * moves.length)]);
        next();
      }, 4000 + Math.random() * 5000);
    };
    next();
    return () => clearTimeout(timer);
  }, [pose, prop, still]);

  useEffect(() => {
    if (!emote) return;
    const timer = setTimeout(() => setEmote(undefined), EMOTE_MS);
    return () => clearTimeout(timer);
  }, [emote]);

  // Tap: a snappy squash and stretch, plus a wave, or a nod when a wave would spill something.
  function greet() {
    if (still) return;
    animate(scope.current, { scaleX: [1, 1.08, 0.94, 1], scaleY: [1, 0.92, 1.06, 1] }, { duration: 0.34, ease: [0.2, 0.8, 0.3, 1] });
    if (FIDGETS[pose]) setEmote(HEAD_ONLY.includes(prop) ? 'nod' : 'greet');
  }

  return (
    <div className={`select-none ${className}`} style={{ width: size }} onClick={greet}>
      <div ref={scope} style={{ transformOrigin: 'bottom center' }}>
        <svg
          className={styles.rig}
          data-pose={pose}
          data-prop={prop}
          data-emote={emote}
          data-flip={pose === 'reviving' && plantSide === 'left' ? '' : undefined}
          viewBox="370 150 1450 1770"
          width={size}
          fill="none"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: WHIZ_RIG }}
        />
      </div>
    </div>
  );
}
