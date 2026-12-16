// Whiz the mascot: source for the four .svg files in this folder. Flat fills, no outlines.
// Regenerate with: node whiz.mjs
import { writeFileSync } from 'node:fs';

const C = {
  fur: '#F59E42', shade: '#E08228', ear: '#FFB8A8', cream: '#FFF3E2', robe: '#5B3A82', robeDark: '#4A2E6C', trim: '#A480CF',
  eye: '#3B2618', rim: '#6B4430', nose: '#8A4A3A', moon: '#FFC800', wood: '#8C583A', gold: '#FFD15C', glow: '#FFE58A',
  cheek: '#FF9EB5', leaf: '#6FBF5F', stem: '#5E9E52', pot: '#C07A4E', potRim: '#A9653E', petal: '#F4A27A', pink: '#FF9EB5',
};

const star4 = (x, y, r) => `M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}z`;
const line = (d, colour, w) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d, colour, extra = '') => `<path d="${d}" fill="${colour}"${extra}/>`;
const anim = (cls, x, y, body, delay = 0) => `<g class="${cls}" style="transform-origin:${x}px ${y}px;animation-delay:${delay}s">${body}</g>`;
const sparkle = (x, y, r, delay = 0, colour = C.gold) => anim('wz-twinkle', x, y, fill(star4(x, y, r), colour), delay);

const CSS = `.wz-bob,.wz-glow,.wz-twinkle,.wz-wave,.wz-wand,.wz-sway,.wz-tail{animation:4s cubic-bezier(.45,0,.55,1) infinite}
.wz-bob{animation-name:wz-bob}.wz-glow{animation-name:wz-glow;animation-duration:2.8s}.wz-twinkle{animation-name:wz-twinkle;animation-duration:3.2s}
.wz-wave{animation-name:wz-wave;animation-duration:3.2s}.wz-wand{animation-name:wz-wand;animation-duration:3.6s}
.wz-sway{animation-name:wz-sway;animation-duration:4.6s}.wz-tail{animation-name:wz-tail;animation-duration:4.2s}
@keyframes wz-bob{50%{transform:translateY(-1.4px)}}@keyframes wz-glow{50%{transform:scale(1.3);opacity:.6}}
@keyframes wz-twinkle{50%{transform:scale(.6);opacity:.5}}@keyframes wz-wave{50%{transform:rotate(16deg)}}
@keyframes wz-wand{50%{transform:rotate(-5deg)}}@keyframes wz-sway{50%{transform:rotate(-4deg)}}@keyframes wz-tail{50%{transform:rotate(7deg)}}
@media (prefers-reduced-motion:reduce){.whiz *{animation:none!important}}`;

// Wand from the paw to its tip, with a soft glowing end.
const wand = ([x, y], [tx, ty]) => `${line(`M${x} ${y}L${tx} ${ty}`, C.wood, 2.6)}
${anim('wz-glow', tx, ty, `<circle cx="${tx}" cy="${ty}" r="5.5" fill="${C.gold}" opacity=".4"/>`)}<circle cx="${tx}" cy="${ty}" r="2.6" fill="${C.glow}"/>`;
// A short sleeve from the shoulder, ending in a round paw.
const arm = ([sx, sy], [px, py]) => `${line(`M${sx} ${sy}L${px} ${py}`, C.robe, 9)}<circle cx="${px}" cy="${py}" r="4.3" fill="${C.fur}"/>`;

function draw(pose) {
  const happy = pose === 'celebrating';

  const tail = anim('wz-tail', 38, 95, line('M38 95C28 98 21 93 22 85C22.500 81 26 80 27.500 82.500', C.fur, 5.5));
  const legs = `<g fill="${C.fur}"><rect x="44" y="96" width="8" height="10" rx="4"/><rect x="60" y="96" width="8" height="10" rx="4"/>
<ellipse cx="47.500" cy="106.500" rx="5.500" ry="3"/><ellipse cx="64.500" cy="106.500" rx="5.500" ry="3"/></g>`;
  const robe = `${fill('M40 73Q56 70 72 73L79 97Q80 101 76 101H36Q32 101 33 97z', C.robe)}
${fill('M66 74L72 73L79 97Q80 101 76 101H71z', C.robeDark, ' opacity=".5"')}
${fill('M51 77H61L65 100.500H47z', C.cream)}`;
  const collar = fill('M37 72Q56 65 75 72Q76 79 69 80Q61 80.500 58 77.500L56 80L54 77.500Q51 80.500 43 80Q36 79 37 72z', C.trim);

  const ears = `${fill('M32 46L34 22Q35 19 37.500 20.500L51 34z', C.fur)}${fill('M35.500 40L36.500 25.500L46 34.500z', C.ear)}
${fill('M80 46L78 22Q77 19 74.500 20.500L61 34z', C.fur)}${fill('M76.500 40L75.500 25.500L66 34.500z', C.ear)}`;
  const head = `${fill('M31 52C31 37 42 33 56 33S81 37 81 52C81 66 70 72 56 72S31 66 31 52z', C.fur)}
${fill('M33 47Q56 41 79 47Q78 51 72 50Q56 47 40 50Q34 51 33 47z', C.shade, ' opacity=".55"')}
<ellipse cx="56" cy="64.500" rx="9" ry="6.300" fill="${C.cream}"/>
<g fill="${C.cheek}" opacity=".55"><ellipse cx="37" cy="63" rx="3.600" ry="2.300"/><ellipse cx="75" cy="63" rx="3.600" ry="2.300"/></g>`;

  const eyes = happy
    ? line('M43 55Q47 50.500 51 55M61 55Q65 50.500 69 55', C.eye, 2.2)
    : [47, 65].map((x) => `<ellipse cx="${x}" cy="54.500" rx="4.300" ry="4.900" fill="${C.eye}"/><circle cx="${x - 1.400}" cy="52.700" r="1.700" fill="#fff"/><circle cx="${x + 1.500}" cy="56.600" r=".8" fill="#fff"/>`).join('');
  const glasses = `<g fill="#fff" fill-opacity=".18" stroke="${C.rim}" stroke-width="2.200"><circle cx="47" cy="54.500" r="8"/><circle cx="65" cy="54.500" r="8"/></g>
${line('M54.600 53Q56 51.600 57.400 53M39 53.500L32.500 51.500M73 53.500L79.500 51.500', C.rim, 2.200)}`;
  const nose = fill('M53.500 61Q56 60 58.500 61Q57.600 63.600 56 63.900Q54.400 63.600 53.500 61z', C.nose);
  const mouth = happy
    ? `${fill('M51.500 65.200Q56 67.200 60.500 65.200Q59.800 71.500 56 71.500Q52.200 71.500 51.500 65.200z', '#8A3B32')}${fill('M53.300 69.500Q56 67.600 58.700 69.500Q57.500 71.400 56 71.400Q54.500 71.400 53.300 69.500z', C.pink)}`
    : line('M56 63.900V65.300M52.600 65.600Q54.600 67.600 56 65.300Q57.400 67.600 59.400 65.600', '#6B3A2A', 1.300);

  const hat = `${fill('M42 40C45 28 50 18 56 10C58 7 57 4.500 53 3C60 2 66 6 66 13C66 22 68 32 71 40Q56 44 42 40z', C.robe)}
${fill('M62 8C66 12 65 22 67 32L71 40Q68 41 65 41.500C63 31 62 20 62 8z', C.robeDark, ' opacity=".55"')}
${fill('M17 45C29 36 83 36 95 45C98 48.500 94 51 89 50C70 45 42 45 23 50C18 51 14 48.500 17 45z', C.robe)}
${fill('M60 18A7 7 0 1 0 63 30A7.500 7.500 0 0 1 60 18z', C.moon)}`;

  const LOW_LEFT = arm([41, 77], [37, 89]);
  const scenes = {
    cheerful: {
      arms: `${LOW_LEFT}${line('M71 77L80 85', C.robe, 9)}${wand([79, 93], [88, 66])}<circle cx="81" cy="85.500" r="4.300" fill="${C.fur}"/>`,
      extra: `${sparkle(97, 60, 4.500)}${sparkle(94, 72, 2.800, -1.200)}${sparkle(87, 55, 2.600, -2.200)}`,
    },
    reviving: {
      arms: `${LOW_LEFT}${anim('wz-wand', 71, 77, `${line('M71 77L81 84', C.robe, 9)}${wand([79, 91], [93, 70])}<circle cx="82" cy="85" r="4.300" fill="${C.fur}"/>`)}`,
      extra: `${sparkle(98, 66, 3.200, -0.600)}${sparkle(93, 78, 2.400, -1.800)}`,
      prop: `${fill('M99 97H117L115 110Q114.700 112 112.700 112H103.300Q101.300 112 101 110z', C.pot)}<rect x="98" y="95" width="20" height="4.500" rx="2" fill="${C.potRim}"/>
${anim('wz-sway', 108, 95, `${line('M108 95C108 87 109 80 105 79C102 78.500 100.500 81 100.500 84', C.stem, 2)}${fill('M108 89Q113 82 117 85Q115 91 108 89z', C.leaf)}
${fill('M96.500 84Q100.500 81 104.500 84L104 90L102 88.500L100.500 91L99 88.500L97 90z', C.petal)}`)}`,
    },
    celebrating: {
      arms: `${arm([41, 77], [27, 66])}${arm([71, 77], [85, 66])}`,
      extra: `${sparkle(14, 50, 4.500)}${sparkle(98, 50, 4, -1)}${sparkle(20, 34, 2.800, -2)}${sparkle(93, 36, 3, -1.500)}`,
      prop: anim('wz-sway', 100, 108, `${line('M100 108V94', C.stem, 2)}${fill('M100 102Q94 97 92 100Q95 105 100 103z', C.leaf)}
<g fill="${C.pink}">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="100" cy="87.800" rx="2.800" ry="3.200" transform="rotate(${a} 100 91)"/>`).join('')}</g><circle cx="100" cy="91" r="2" fill="${C.moon}"/>`),
    },
    encouraging: {
      arms: `${line('M41 77L40 87', C.robe, 9)}${wand([42, 89], [25, 102])}<circle cx="41" cy="89" r="4.300" fill="${C.fur}"/>
${anim('wz-wave', 71, 77, arm([71, 77], [85, 64]))}`,
      extra: '',
    },
  }[pose];

  const title = { cheerful: 'Whiz holds up his glowing wand', reviving: 'Whiz casts a sparkle for a thirsty flower', celebrating: 'Whiz celebrates with sparkles', encouraging: 'Whiz waves hello' }[pose];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" class="whiz" role="img" aria-label="${title}">
<style>${CSS}</style>
<ellipse cx="56" cy="109" rx="27" ry="3.500" fill="#3c3c3c" opacity=".07"/>
${scenes.prop ?? ''}
<g class="wz-bob">
${tail}${legs}${robe}${scenes.arms}${collar}${ears}${head}${eyes}${glasses}${nose}${mouth}${hat}
</g>
${scenes.extra}
</svg>
`;
}

for (const pose of ['cheerful', 'reviving', 'celebrating', 'encouraging']) {
  writeFileSync(new URL(`./${pose}.svg`, import.meta.url), draw(pose));
}
