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
  /** Show only the top part of him, as a fraction (0.7 = hat to chest). The cut-off is straight across the bottom. */
  crop?: number;
  /** Only wave: once after loading, then at random every 4 to 9 s. */
  waveOnly?: boolean;
  /** Render a native button (default) or a passive container when wrapped in a parent interactive control. */
  interactive?: boolean;
  /** Incrementing this triggers the greet squash-and-wave animation externally. */
  greetTick?: number;
  className?: string;
};

export function WhizMascot({ pose, size, prop: asked = 'wand', plantSide = 'right', crop, waveOnly = false, interactive = true, greetTick = 0, className = '' }: Readonly<Props>) {
  // Thinking needs a free paw, which the book does not leave.
  const prop = pose === 'thinking' && asked === 'book' ? 'wand' : asked;
  const still = useReducedMotion() ?? false;
  const [scope, animate] = useAnimate();
  const [emote, setEmote] = useState<Emote>();

  useEffect(() => {
    const moves = FIDGETS[pose]?.filter((move) => allowed(prop, move) && (!waveOnly || move === 'wave'));
    if (!moves?.length || still) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = (first: boolean) => {
      timer = setTimeout(() => {
        setEmote(moves[Math.floor(Math.random() * moves.length)]);
        next(false);
      }, first && waveOnly ? 700 : 4000 + Math.random() * 5000);
    };
    next(true);
    return () => clearTimeout(timer);
  }, [pose, prop, still, waveOnly]);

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

  useEffect(() => {
    if (greetTick <= 0 || still) return;
    animate(scope.current, { scaleX: [1, 1.08, 0.94, 1], scaleY: [1, 0.92, 1.06, 1] }, { duration: 0.34, ease: [0.2, 0.8, 0.3, 1] });
    if (!FIDGETS[pose]) return;
    const timer = setTimeout(() => setEmote(HEAD_ONLY.includes(prop) ? 'nod' : 'greet'), 0);
    return () => clearTimeout(timer);
  }, [greetTick, still, pose, prop, animate, scope]);

  const boxStyle = { width: size, ...(crop ? { height: size * (1770 / 1450) * crop, clipPath: 'inset(-80px -80px 0 -80px)' } : {}) };
  const rig = (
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
  );

  if (!interactive) {
    return (
      <div className={`select-none ${className}`} style={boxStyle}>
        {rig}
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-label="Greet Whiz"
      className={`block appearance-none border-0 bg-transparent p-0 text-left select-none ${className}`}
      style={boxStyle}
      onClick={greet}
    >
      {rig}
    </button>
  );
}
