import type { CSSProperties } from 'react';
import styles from './quiz-progress.module.css';

const STREAK_FROM = 3;
const BLAZE_FROM = 5; // the badge turns orange-gold with a flame
const SPARKS = [[-14, -22], [10, -26], [22, -6], [16, 20], [-10, 22]];

/** `streak` is the current run of right answers: see `streak()` in lib/round.ts. */
export function QuizProgress({ answered, total, streak }: { answered: number; total: number; streak: number }) {
  const percent = `${Math.min(100, (answered / total) * 100)}%`;
  const hot = streak >= STREAK_FROM;
  const big = hot && streak % 5 === 0;
  const blaze = streak >= BLAZE_FROM;
  return (
    <div className={`${styles.wrap} ${hot ? styles.hot : ''} ${big ? styles.big : ''} ${blaze ? styles.blaze : ''}`}>
      <div className={styles.track} role="progressbar" aria-label="Questions answered" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered}>
        <div className={styles.fill} style={{ width: percent }}><div className={styles.gold} /></div>
        {hot && (
          <span className={styles.star} style={{ left: percent }} aria-hidden="true">
            {/* Keyed by the streak, so each further right answer plays the pop again */}
            <svg key={streak} viewBox="0 0 24 24"><path d="M12 3l2.700 5.800 6.300.800-4.600 4.400 1.200 6.300L12 17.200l-5.600 3.100 1.200-6.300L3 9.600l6.300-.800z" fill="#FFC800" stroke="#FFC800" strokeWidth="2.500" strokeLinejoin="round" /></svg>
            {SPARKS.map(([x, y], i) => <i key={`${streak}-${i}`} className={styles.spark} style={{ '--x': `${x}px`, '--y': `${y}px` } as CSSProperties} />)}
          </span>
        )}
      </div>
      <div role="status">{hot && (
        <span key={streak} className={styles.label}>
          {/* Keyed by the streak so each right answer pops the badge again */}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {blaze
              ? <path d="M12.500 2c.5 4-3.500 6-3.500 10 0 1 .3 1.800.8 2.500C8 14 6.500 12.500 6.500 10 4 12 3.500 14 3.500 15.500 3.500 19.400 7.200 22 12 22s8.500-2.600 8.500-6.500c0-3-2-5-3.500-7-.3 2-1.200 3.200-2.200 3.800.5-3.500-.6-7.500-2.800-10.300z" fill="#FF6B00" stroke="#C2410C" strokeWidth="1.500" strokeLinejoin="round" />
              : <path d="M12 3l2.700 5.800 6.300.8-4.600 4.400 1.200 6.300L12 17.200l-5.600 3.100 1.200-6.300L3 9.600l6.300-.8z" fill="#F5A623" stroke="#C77E00" strokeWidth="1.800" strokeLinejoin="round" />}
          </svg>
          {streak} in a row
        </span>
      )}</div>
    </div>
  );
}
