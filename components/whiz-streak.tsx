import { WhizMascot } from './whiz-mascot';
import styles from './whiz-streak.module.css';

/**
 * Whiz pops up with the star at 3 in a row, then at every fifth.
 * Put it inside the answer feedback banner, which must be `position: relative` and must not clip its overflow.
 */
export function WhizStreak({ streak }: { streak: number }) {
  if (streak !== 3 && (streak === 0 || streak % 5 !== 0)) return null;
  return (
    <div key={streak} className={styles.window} aria-hidden="true">
      <div className={styles.peek}><WhizMascot pose="celebrating" prop="star" size={104} /></div>
    </div>
  );
}
