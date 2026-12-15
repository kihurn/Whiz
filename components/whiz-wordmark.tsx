import styles from './whiz-wordmark.module.css';

// The pressed edge points straight down, as on the buttons. Stacked copies keep its sides solid.
const EDGE = Array.from({ length: 15 }, (_, i) => 30 - i * 2);

// Hand-drawn letters, each with its own tilt and height. Drawn left to right.
const LETTERS = [
  { name: 'W', move: 'rotate(-4 114 125)', d: 'M10 56L58 50L79 138L101 80L133 80L151 136L172 48L218 56L181 200L129 200L115 144L97 200L46 200z' },
  { name: 'h', move: 'translate(0 -8) rotate(1.5 296 120)', d: 'M238 40L284 46L281 110C300 88 352 88 353 138L355 200L309 200L308 150C307 132 285 132 283 150L282 200L237 200z' },
  { name: 'i', move: 'translate(2 1) rotate(-2 400 153)', d: 'M378 110L422 106L424 200L377 200z' },
  { name: 'z', move: 'translate(10 7) rotate(3 493 150)', d: 'M446 102L540 97L541 130L500 163L545 160L543 202L443 202L444 170L485 137L446 140z' },
];

/** The word "Whiz" as a logo. A sprout dots the i and pops up once when the page opens. */
export function WhizWordmark({ width }: { width: number }) {
  return (
    <svg viewBox="-6 -14 576 270" width={width} role="img" aria-label="Whiz" strokeWidth="14" strokeLinejoin="round">
      {LETTERS.map(({ name, move, d }) => (
        <g key={name}>
          {name === 'i' && (
            <g transform={`${move} translate(54 6)`} fill="none">
              <g className={styles.sprout}>
                <path d="M346 98C346 76 347 62 350 50" stroke="#36963B" strokeWidth="8" strokeLinecap="round" />
                <path d="M349 58C322 62 306 46 304 24C330 20 348 34 349 58z" fill="#6CCB70" />
                <path d="M350 52C352 26 370 12 396 14C396 40 378 54 350 52z" fill="#48B84E" />
              </g>
            </g>
          )}
          {EDGE.map((y) => (
            <path key={y} d={d} transform={`translate(0 ${y}) ${move}`} fill="#36963B" stroke="#36963B" />
          ))}
          <path d={d} transform={move} fill="#48B84E" stroke="#48B84E" />
        </g>
      ))}
    </svg>
  );
}
