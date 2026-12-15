'use client';

import { useAnimate, useReducedMotion } from 'framer-motion';
import styles from './whiz-mascot.module.css';
import { WHIZ_PEEK } from './whiz-rig';

/** Whiz's head, cut flat at the bottom. Put it right above a card, and his paw hangs over the edge. */
export function WhizPeek({ size }: { size: number }) {
  const still = useReducedMotion() ?? false;
  const [scope, animate] = useAnimate<SVGSVGElement>();

  // Tap: he ducks behind the card, then peeks out again.
  function duck() {
    if (still) return;
    animate('.w-duck', { y: [0, 1000, 1000, 0] }, { duration: 1.1, times: [0, 0.25, 0.6, 1], ease: ['easeIn', 'linear', [0.2, 1.1, 0.4, 1]] });
  }

  return (
    <svg
      ref={scope}
      className={`relative z-10 select-none ${styles.rig}`}
      viewBox="430 160 1170 955"
      width={size}
      fill="none"
      aria-hidden="true"
      onClick={duck}
      dangerouslySetInnerHTML={{ __html: WHIZ_PEEK }}
    />
  );
}
