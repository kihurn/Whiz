// Meadow art: original inline SVG, no dependencies. Gradients live in ART.defs and must sit in an SVG
// that is always rendered; a display:none ancestor breaks every reference to them.
const grad = (id: string, a: string, b: string) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const defs = [
  grad('soil', '#9a6b52', '#76503f'), grad('rim', '#ffffff', '#e5e3dc'), grad('stone', '#e7e6e0', '#d5d3cb'), grad('stone-soft', '#f3f1ea', '#d5d3cb'),
  grad('grass', '#8fd890', '#48b84e'), grad('leaf', '#7fd683', '#36963b'),
  grad('petal', '#ffb0b0', '#ff9494'), grad('petal-in', '#ffe3a0', '#ffd15c'), grad('lavender', '#ddd0f3', '#c4a7e7'), grad('sky', '#b5ddff', '#7cc6fe'),
  grad('gold', '#ffe08a', '#f5a623'), grad('jade', '#c9f2cb', '#7fd683'), grad('sand', '#f6ecd6', '#dcc9a0'), grad('sandstone', '#f1e4c8', '#cfb98c'), grad('heart', '#ffa3a3', '#ff8e8e'), grad('water', '#cbe8ff', '#7cc6fe'), grad('wood', '#d3a176', '#a9744f'),
  '<linearGradient id="aozame" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5b8def" stop-opacity=".8"/><stop offset="1" stop-color="#5b8def" stop-opacity="0"/></linearGradient>',
  '<radialGradient id="storm-glow"><stop offset=".2" stop-color="#141d3d" stop-opacity=".2"/><stop offset="1" stop-color="#141d3d" stop-opacity="0"/></radialGradient>',
  '<clipPath id="head-clip"><circle cx="60" cy="38" r="28"/></clipPath>',
  ...['#ff9494', '#7cc6fe', '#ffd15c', '#c4a7e7'].map((c) => `<radialGradient id="halo-${c.slice(1)}"><stop offset=".45" stop-color="${c}" stop-opacity=".75"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`),
].join('');

const g = (id: string) => `url(#${id})`;
const shine = (x: number, y: number, rx: number, ry: number, o = 0.55) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff" opacity="${o}"/>`;

// Raised planter bed: soft ground shadow, side face, rim, then soil, grass or stone on top.
const plot = (top: string, rim = 'rim', edge = '#d4d1c7') => `
  <ellipse cx="60" cy="112" rx="48" ry="6" fill="#3c3c3c" opacity=".08"/>
  <path d="M10 88v10c0 9 22 16 50 16s50-7 50-16V88z" fill="${edge}"/>
  <ellipse cx="60" cy="88" rx="50" ry="17" fill="${g(rim)}" stroke="${edge}" stroke-width="1.5"/>
  <ellipse cx="60" cy="87" rx="41" ry="12" fill="${g(top)}"/>
  ${shine(40, 82, 13, 2, 0.35)}`;

// The planter's shadow, side face and rim in green, for the next stage. It replaces the first three shapes of plot().
const greenBase = `<ellipse cx="60" cy="112" rx="48" ry="6" fill="#36963b" opacity=".22"/>
  <path d="M10 88v10c0 9 22 16 50 16s50-7 50-16V88z" fill="#36963b"/>
  <ellipse cx="60" cy="88" rx="50" ry="17" fill="${g('jade')}" stroke="#36963b" stroke-width="1.5"/>`;

const leaf = (x: number, y: number, angle: number, size: number, fill = 'leaf') => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${size})"><g class="leaf">
  <path d="M0 0C6-12 22-13 30-4 22 8 7 8 0 0z" fill="${g(fill)}"/>
  <path d="M2-.5C11-3 19-3 26-4" stroke="#fff" stroke-width="1.4" fill="none" opacity=".5" stroke-linecap="round"/></g></g>`;

const stem = (d: string, colour = '#36963b') => `<path class="stem" pathLength="1" d="${d}" stroke="${colour}" stroke-width="5" fill="none" stroke-linecap="round"/>`;

// One flower head. Every petal is its own .petal group so the bloom can open them in turn.
type Ring = [count: number, shape: string, turn: number, delay: number];
const head = (x: number, y: number, s: number, rings: Ring[], centre: string) => `<g transform="translate(${x} ${y}) scale(${s}) translate(${-x} ${-y})">${rings.map(([n, shape, turn, delay]) =>
  Array.from({ length: n }, (_, i) => `<g transform="rotate(${turn + (360 / n) * i} ${x} ${y})"><g class="petal" style="transform-origin:${x}px ${y}px;animation-delay:${delay + i * Math.round(280 / n)}ms">${shape}</g></g>`).join('')).join('')}
  <g class="heart-of" style="transform-origin:${x}px ${y}px">${centre}</g></g>`;
const oval = (x: number, y: number, rx: number, ry: number, dist: number, fill: string) => `<ellipse cx="${x}" cy="${y - dist}" rx="${rx}" ry="${ry}" fill="${fill}"/>${shine(x - rx / 3, y - dist - ry / 3, rx / 4, ry / 3, 0.4)}`;
const eye = (x: number, y: number, r: number, fill = g('gold')) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>${shine(x - r / 3, y - r / 3, r / 3, r / 4)}`;

const flower = (x: number, y: number, s: number, petal = g('petal'), inner = '#ffffff99') =>
  head(x, y, s, [[8, oval(x, y, 9, 14, 15, petal), 0, 120], [6, oval(x, y, 6.5, 10, 9, inner), 30, 360]], eye(x, y, 8.5));

// The five flower types. A stage keeps one for good, picked from its chapter id.
export type Flower = 'blossom' | 'daisy' | 'sunflower' | 'cosmos' | 'tulip';
const TYPES: Record<Flower, { colour: string; bud: string; draw: (x: number, y: number, s: number) => string }> = {
  blossom: { colour: '#ff9494', bud: 'petal', draw: (x, y, s) => flower(x, y, s, g('petal'), '#ffb8b8') },
  daisy: { colour: '#7cc6fe', bud: 'sky', draw: (x, y, s) => head(x, y, s, [[12, oval(x, y, 5, 14, 17, g('sky')), 0, 120]], eye(x, y, 10)) },
  sunflower: { colour: '#ffd15c', bud: 'gold', draw: (x, y, s) => head(x, y, s,
    [[14, `<path d="M${x} ${y - 33}q9 10 4 24h-8q-5-14 4-24z" fill="${g('gold')}"/>`, 0, 120]],
    `${eye(x, y, 12, '#76503f')}<g fill="#ffd15c">${[[-4, -3], [4, -2], [0, 4], [-5, 4], [5, 5]].map(([a, b]) => `<circle cx="${x + a}" cy="${y + b}" r="1.3"/>`).join('')}</g>`) },
  cosmos: { colour: '#c4a7e7', bud: 'lavender', draw: (x, y, s) => head(x, y, s,
    [[5, `${oval(x, y, 13, 14, 15, g('lavender'))}<path d="M${x} ${y - 9}v-13" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>`, 0, 120]], eye(x, y, 8)) },
  tulip: { colour: '#ff9494', bud: 'petal', draw: (x, y, s) => head(x, y, s,
    [[1, `<path d="M${x - 22} ${y - 20}C${x - 30} ${y + 12} ${x - 14} ${y + 22} ${x} ${y + 22}S${x + 30} ${y + 12} ${x + 22} ${y - 20}L${x + 11} ${y - 8} ${x} ${y - 26} ${x - 11} ${y - 8}z" fill="${g('petal')}"/>
      <path d="M${x} ${y - 26}C${x - 15} ${y - 8} ${x - 15} ${y + 10} ${x} ${y + 22}C${x + 15} ${y + 10} ${x + 15} ${y - 8} ${x} ${y - 26}z" fill="#ffb8b8"/>${shine(x - 15, y - 2, 3, 8, 0.45)}`, 0, 120]], '') },
};
const FLOWERS = Object.keys(TYPES) as Flower[];
const flowerFor = (id: string) => FLOWERS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 93) % 5];

const mound = `<path d="M36 88c2-13 11-20 24-20s22 7 24 20c-6 5-42 5-48 0z" fill="${g('stone-soft')}" stroke="#c2c0b6" stroke-width="2"/>
  <g transform="rotate(-20 60 70)"><ellipse cx="60" cy="68" rx="9" ry="11" fill="${g('stone')}" stroke="#c2c0b6" stroke-width="2"/>${shine(57, 64, 2.5, 4, 0.8)}</g>`;

const tuft = (x: number, y: number, c = '#36963b') => `<path d="M${x - 6} ${y}q1-7 3-9 1 4 2 6 1-8 4-11 0 7 1 10 2-5 5-7-1 7-2 11z" fill="${c}"/>`;

const bud = (petal: string, inner: string) => `<g class="bud">
  <path d="M60 14c13 8 15 24 0 32-15-8-13-24 0-32z" fill="${g(petal)}"/>
  <path d="M60 17c-6 9-6 19 0 28 6-9 6-19 0-28z" fill="${inner}"/>
  <path d="M47 36c3 10 8 13 13 13s10-3 13-13c-5 2-8 5-13 5s-8-3-13-5z" fill="${g('leaf')}"/>${shine(54, 26, 2.5, 6, 0.55)}</g>`;

// Extra garden detail for each clear after mastering. Tier is capped at 3.
const sway = (body: string, delay = 0, cls = 'sway') => `<g class="${cls}" style="--d:${delay}s">${body}</g>`;

// The shine on a mastered flower: a halo in its own colour, a glint passing over the petals, twinkles.
const halo = (colour: string) => `<circle class="halo" style="transform-origin:60px 38px" cx="60" cy="38" r="40" fill="url(#halo-${colour.slice(1)})"/>`;
const shimmer = () => `<g clip-path="url(#head-clip)"><g class="glint" transform="translate(-80 0)"><path d="M62 0h11L58 80H47z" fill="#fff" opacity=".65"/></g></g>
  ${[[42, 24, 5, 0], [78, 32, 4, -0.8], [66, 58, 3.5, -1.5], [54, 14, 3, -2.1]].map(([x, y, r, d]) => `<path class="twinkle" style="transform-origin:${x}px ${y}px;--d:${d}s" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z" fill="#fff"/>`).join('')}`;

const garden = [
  `${tuft(24, 88)}${sway(stem('M27 88q-3-12-1-20') + flower(26, 66, 0.42, '#7cc6fe'), -1.4)}`,
  `${tuft(97, 89)}${sway(stem('M93 89q4-14 2-24') + flower(96, 62, 0.46, '#c4a7e7'), -2.6)}${tuft(44, 96)}`,
  `${tuft(78, 98)}<circle cx="40" cy="94" r="4" fill="#ffd15c"/><circle cx="82" cy="93" r="3.2" fill="#7cc6fe"/>
   <g class="flutter"><path d="M98 24c6-9 14-6 11 1-2 5-8 4-11-1zM98 24c-6-9-14-6-11 1 2 5 8 4 11-1z" fill="#ffd15c"/><path d="M98 20v9" stroke="#76503f" stroke-width="2" stroke-linecap="round"/></g>`,
];

const sparkle = (x: number, y: number, r: number) => `<path class="sparkle twinkle" style="transform-origin:${x}px ${y}px;--d:${-(x % 3)}s" d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z" fill="${g('gold')}"/>`;

export type ArtStage = 'stone' | 'learning' | 'getting-there' | 'mastered' | 'refresh';
const stages: Record<ArtStage, (tier: number, type: Flower) => string> = {
  stone: () => `${plot('stone', 'stone', '#c2c0b6')}${sway(mound, 0, 'seedling')}`,
  learning: () => `${plot('soil')}
    ${sway(stem('M60 89q-2-18 1-34') + leaf(60, 62, -32, 1) + leaf(60, 68, 208, 0.9) + leaf(61, 55, -75, 0.5), -0.6)}`,
  'getting-there': (tier, type) => `<circle cx="60" cy="34" r="30" fill="#ffd15c" opacity=".22"/>${plot('soil')}${tuft(33, 90)}${tuft(86, 91)}
    ${sway(stem('M60 90q-4-24 0-44') + leaf(58, 76, -22, 1) + leaf(58, 68, 200, 0.95) + bud(TYPES[type].bud, '#ffffff66'), -1.8)}${sparkle(90, 24, 6)}`,
  mastered: (tier, type) => `${plot('grass')}${tuft(40, 93)}${tuft(83, 92)}
    ${sway(stem('M60 89q-4-22 0-46') + leaf(58, 78, -20, 0.95) + leaf(58, 72, 202, 0.9) + halo(TYPES[type].colour) + TYPES[type].draw(60, 38, 1.08) + shimmer())}
    ${garden.slice(0, Math.min(tier, 3)).map((t) => `<g class="tier">${t}</g>`).join('')}
    ${sparkle(98, 46, 6)}${sparkle(20, 36, 4.5)}`,
  // Thirsty: the stage's own flower drooping, with anime gloom. Tapered streaks behind the stem, a blue
  // shade with hatch lines over the top half of the head, one sweatdrop. No cracked soil.
  refresh: (tier, type) => `<ellipse class="glow" style="transform-origin:60px 70px" cx="60" cy="70" rx="54" ry="48" fill="url(#storm-glow)"/>
    ${plot('soil')}
    <g class="tatesen" fill="#5b76a8" opacity=".75">${[[24, 36, 30, 0.8], [33, 22, 40, -0.7], [41, 40, 26, 0.6], [50, 18, 30, -0.8]].map(([x, y, len, j]) => `<path d="M${x} ${y}q${1.3 + j} ${len / 2} ${j} ${len}q${-1.3 - j} ${-len / 2} ${-j} ${-len}z"/>`).join('')}</g>
    ${sway(`${stem('M55 89q-6-30 8-40 12-7 17 9', '#8fae7a')}${leaf(52, 72, 160, 0.8)}${leaf(54, 80, 25, 0.75)}
      <g transform="rotate(130 80 62)" style="filter:saturate(.75)">${TYPES[type].draw(80, 62, 0.7)}</g>
      <mask id="face-${type}" maskUnits="userSpaceOnUse" x="44" y="26" width="72" height="72" style="mask-type:alpha"><g transform="rotate(130 80 62)">${TYPES[type].draw(80, 62, 0.7)}</g></mask>
      <g mask="url(#face-${type})"><g class="aozame"><rect x="52" y="36" width="56" height="30" fill="url(#aozame)"/>${[[62, 22], [67, 17], [72, 24], [77, 19], [82, 26], [87, 18], [92, 23], [98, 16]].map(([x, len]) => `<path d="M${x} 36v${len}" stroke="#4a6fa5" stroke-width="1.2" stroke-linecap="round" opacity=".8"/>`).join('')}</g></g>`, 0, 'droop')}
    <g class="drop"><path d="M109 26c7 10 10 14 10 19a10 10 0 01-20 0c0-5 3-9 10-19z" fill="#6bc4ff"/><path d="M102.500 43.500c-1 5 2 9.500 7 10-6 1.500-10.500-3-9.500-9 .4-2 2.700-2.500 2.500-1z" fill="#fff" opacity=".75"/></g>`,
};

// The test archway: warm sandstone posts and arch with a gold edge, on a sandy base.
const test = () => `${plot('sand', 'rim', '#c9b88e')}
  <rect x="29" y="34" width="9" height="55" rx="4.5" fill="${g('sandstone')}"/><rect x="82" y="34" width="9" height="55" rx="4.5" fill="${g('sandstone')}"/>
  <rect x="27" y="82" width="13" height="7" rx="3" fill="#cfb98c"/><rect x="80" y="82" width="13" height="7" rx="3" fill="#cfb98c"/>
  <path d="M33 44c0-36 54-36 54 0" stroke="#cfb98c" stroke-width="9" fill="none" stroke-linecap="round"/>
  <path d="M33 42c0-33 54-33 54 0" stroke="${g('gold')}" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M60 6l3 5h-6z" fill="${g('gold')}"/>
  ${leaf(35, 34, 200, 0.55)}${leaf(46, 18, -70, 0.45)}${leaf(84, 33, -25, 0.55)}${sway(flower(34, 40, 0.34), -0.5)}${sway(flower(73, 19, 0.3, '#7cc6fe'), -2)}
  <g class="flag"><path d="M44 46h32l-7 9 7 9H44z" fill="${g('gold')}"/>${shine(52, 50, 6, 1.6, 0.6)}</g>`;

const final = () => `${plot('grass')}
  <path d="M54 90c3-14 2-24-3-32h18c-5 8-6 18-3 32z" fill="${g('wood')}"/>
  <g class="sway" style="--d:-1s"><g fill="${g('leaf')}"><circle cx="38" cy="46" r="21"/><circle cx="82" cy="46" r="21"/><circle cx="60" cy="31" r="28"/><circle cx="60" cy="52" r="21"/></g>
  ${shine(48, 17, 11, 6, 0.3)}${flower(40, 44, 0.42)}${flower(79, 40, 0.46, '#c4a7e7')}${flower(60, 22, 0.38, '#7cc6fe')}${flower(62, 54, 0.34)}</g>
  ${tuft(33, 93)}${tuft(89, 92)}${sparkle(104, 18, 7)}${sparkle(13, 22, 5)}`;

// Three-part progress ring that sits on the planter rim: one part per clear.
const ring = (n: number) => `<g fill="none" stroke-linecap="round">${[
  'M10 91C12 99 22 104 33 106', 'M45 108.500C55 109.500 65 109.500 75 108.500', 'M87 106C98 104 108 99 110 91'
].map((d, i) => `<path d="${d}" stroke="#fff" stroke-width="10"/><path d="${d}" stroke="#d4d1c7" stroke-width="7"/>${i < n ? `<path class="seg${i === n - 1 ? ' seg-new' : ''}" pathLength="1" d="${d}" stroke="#48b84e" stroke-width="7"/>` : ''}`).join('')}</g>`;

const HEART = 'M24 42C9 33 4 25 4 17 4 10 9 6 15 6c4 0 7 2 9 6 2-4 5-6 9-6 6 0 11 4 11 11 0 8-5 16-20 25z';
const heart = (full = true) => full
  ? `<path d="${HEART}" fill="#e26d6d" transform="translate(0 2.500)"/><path d="${HEART}" fill="${g('heart')}"/>${shine(14, 15, 5, 3.5, 0.6)}`
  : `<path d="${HEART}" fill="#f3f1ea" stroke="#9e9b93" stroke-width="2.500" stroke-dasharray="5 4"/>`;

const STAR = 'M24 4c2 0 3 2 5 7l2 4 9 1c6 1 6 3 2 7l-6 6 2 9c1 6-1 7-6 4l-8-4-8 4c-5 3-7 2-6-4l2-9-6-6c-4-4-4-6 2-7l9-1 2-4c2-5 3-7 5-7z';
const star = () => `<path d="${STAR}" fill="#f5a623" transform="translate(0 2.500)"/><path d="${STAR}" fill="${g('gold')}"/>${shine(18, 20, 4, 2.5, 0.75)}`;

// Target with an arrow, for the training button. White on the green button, stone ink when shadowed.
const train = () => `<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="13" r="8.5"/><circle cx="11" cy="13" r="3.5"/><path d="M11 13l8-8M16.5 3.500V7.500H20.500"/></g>`;

// A tiny flat wildflower for the margins beside a mastered stage.
// Flat top-down blossoms for the empty margins beside mastered stages: no stems, no grass.
const bloom = (x: number, y: number, r: number, c: string, petals = 5, turn = 0, delay = 0) => sway(`<g fill="${c}">${Array.from({ length: petals }, (_, i) =>
  `<ellipse cx="${x}" cy="${y - r * 0.54}" rx="${petals > 5 ? r * 0.22 : r * 0.48}" ry="${r * 0.48}" transform="rotate(${turn + (360 / petals) * i} ${x} ${y})"/>`).join('')}
  <circle cx="${x}" cy="${y}" r="${r * 0.42}"/></g><circle cx="${x}" cy="${y}" r="${r * 0.22}" fill="${c === '#FFD166' ? '#f5a623' : '#fff'}"/>`, delay);
const C = ['#FF9EB5', '#7CC6FE', '#FFD166', '#C4A7E7'];
// name: [viewBox, draw(colour offset)]
export type Decor = 'bouquet' | 'blossom' | 'daisy' | 'pair' | 'sprig' | 'tuft' | 'pebbles';
const DECOR: Record<Decor, [viewBox: string, draw: (n: number) => string]> = {
  bouquet: ['0 0 54 46', (n) => bloom(20, 22, 13, C[n % 4]) + bloom(39, 17, 11, C[(n + 1) % 4], 5, 30, -1.3) + bloom(36, 33, 10, C[(n + 2) % 4], 5, 55, -2.6)],
  blossom: ['0 0 40 40', (n) => bloom(20, 20, 18, C[n % 4], 5, 12)],
  daisy: ['0 0 40 40', (n) => bloom(20, 20, 18, C[(n + 1) % 4], 10, 0, -0.8)],
  pair: ['0 0 48 34', (n) => bloom(15, 19, 14, C[(n + 2) % 4], 6, 20) + bloom(36, 12, 10, C[(n + 3) % 4], 5, 0, -1.9)],
  tuft: ['0 0 40 24', (n) => tuft(12, 22, n % 2 ? '#48b84e' : '#36963b') + tuft(27, 22, '#48b84e') + tuft(20, 20, '#36963b')],
  pebbles: ['0 0 40 22', (n) => `<ellipse cx="12" cy="15" rx="9" ry="5" fill="#a9a79c"/><ellipse cx="12" cy="13.500" rx="9" ry="5" fill="${g('stone-soft')}"/><ellipse cx="29" cy="17" rx="6" ry="3.500" fill="#a9a79c"/><ellipse cx="29" cy="15.500" rx="6" ry="3.500" fill="${g('stone')}"/>${n % 2 ? `<ellipse cx="21" cy="8" rx="4" ry="2.500" fill="${g('stone-soft')}"/>` : ''}`],
  sprig: ['0 0 30 28', (n) => bloom(8, 18, 7, C[(n + 3) % 4], 4) + bloom(21, 8, 6, C[n % 4], 4, 45, -1) + bloom(23, 22, 5, C[(n + 1) % 4], 4, 20, -2)],
};

// Calm evening sprout for the out-of-hearts pause.
const rest = () => `<circle cx="60" cy="60" r="56" fill="#7cc6fe" opacity=".18"/>
  <path d="M86 18a17 17 0 1015 26 14 14 0 01-15-26z" fill="${g('gold')}"/>${sparkle(30, 30, 5)}${sparkle(48, 17, 3.500)}${sparkle(22, 54, 3)}
  <g transform="translate(12 14) scale(.8)">${plot('soil')}${sway(stem('M60 89q-3-14 2-24') + leaf(62, 66, -10, 0.8) + leaf(61, 72, 195, 0.7))}</g>`;

const svg = (body: string, box = '0 0 120 120', cls = 'art') => `<svg class="${cls}" viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;

export const ART = {
  defs,
  flowerFor,
  // `next`: the stage to do now stands on a green base.
  stage: (state: ArtStage, { tier = 0, clears, id = '', next = false }: { tier?: number; clears?: number; id?: string; next?: boolean } = {}) => {
    const art = stages[state](tier, id ? flowerFor(id) : 'blossom');
    return svg((next ? art.replace(/<ellipse cx="60" cy="112"[\s\S]*?<ellipse cx="60" cy="88"[^>]*\/>/, greenBase) : art) + (clears === undefined ? '' : ring(clears)));
  },
  test: () => svg(test()),
  final: () => svg(final()),
  rest: () => svg(rest()),
  heart: (full = true) => svg(heart(full), '0 0 48 48', 'art heart'),
  star: () => svg(star(), '0 0 48 48', 'art star'),
  train: () => svg(train(), '0 0 24 24'),
  decor: (name: Decor, n = 0) => svg(DECOR[name][1](n), DECOR[name][0]),
};
