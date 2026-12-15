import styles from './whiz-wordmark.module.css';

const EDGE = 13; // the pressed edge points straight down, as on the buttons

// Hand-drawn letters, each with its own tilt and height. Drawn left to right.
const LETTERS = [
  { name: 'W', move: 'rotate(-4 114 125)', d: 'M10 56L58 50L79 138L101 80L133 80L151 136L172 48L218 56L181 200L129 200L115 144L97 200L46 200z' },
  { name: 'h', move: 'translate(11 -8) rotate(1.5 296 120)', d: 'M238 40L284 46L281 104C300 82 368 82 369 138L371 200L325 200L324 152C323 132 287 132 286 152L285 200L237 200z' },
  { name: 'i', move: 'translate(36 1) rotate(-2 400 153)', d: 'M378 110L422 106L424 200L377 200z' },
  { name: 'z', move: 'translate(50 7) rotate(3 493 150)', d: 'M444 96L548 90L549 116L505 178L550 176L548 202L440 203L441 176L487 117L445 119z' },
];

/** The word "Whiz" as a logo. A sprout dots the i and pops up once when the page opens. */
export function WhizWordmark({ width }: { width: number }) {
  return (
    <svg viewBox="-10 -12 626 254" width={width} role="img" aria-label="Whiz" strokeWidth="21" strokeLinejoin="round">
      {LETTERS.map(({ name, move, d }) => (
        <g key={name}>
          {name === 'i' && (
            <g transform={`${move} translate(54 0)`} fill="none">
              <g className={styles.sprout}>
                <path d="M346 98C346 76 347 62 350 50" stroke="#36963B" strokeWidth="11" strokeLinecap="round" />
                <path d="M349 58C322 62 306 46 304 24C330 20 348 34 349 58z" fill="#6CCB70" stroke="#6CCB70" strokeWidth="5" />
                <path d="M350 52C352 26 370 12 396 14C396 40 378 54 350 52z" fill="#48B84E" stroke="#48B84E" strokeWidth="5" />
              </g>
            </g>
          )}
          <path d={d} transform={`translate(0 ${EDGE}) ${move}`} fill="#36963B" stroke="#36963B" />
          <path d={d} transform={move} fill="#48B84E" stroke="#48B84E" />
        </g>
      ))}
    </svg>
  );
}
