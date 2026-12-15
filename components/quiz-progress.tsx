import type { CSSProperties } from 'react';
import styles from './quiz-progress.module.css';

const STREAK_FROM = 3;
const SPARKS = [[-14, -22], [10, -26], [22, -6], [16, 20], [-10, 22]];

/** `streak` is the current run of right answers: see `streak()` in lib/round.ts. */
export function QuizProgress({ answered, total, streak }: { answered: number; total: number; streak: number }) {
  const percent = `${Math.min(100, (answered / total) * 100)}%`;
  const hot = streak >= STREAK_FROM;
  const big = hot && streak % 5 === 0;
  return (
    <div className={`${styles.wrap} ${hot ? styles.hot : ''} ${big ? styles.big : ''}`}>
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
      <div role="status">{hot && <span key={streak} className={styles.label}>{streak} in a row</span>}</div>
    </div>
  );
}
