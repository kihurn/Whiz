// Writes one standalone .svg per picture from art.js, and copies art.js into ../meadow.html
// so the mockup opens as a single file. Run: node export.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import './art.js';

const A = globalThis.ART;
const files = {
  'stage-stone': A.stage('stone'),
  'stage-learning': A.stage('learning', { clears: 1 }),
  'stage-getting-there': A.stage('getting-there', { clears: 2 }),
  ...Object.fromEntries(A.types.map((flower) => [`stage-mastered-${flower}`, A.stage('mastered', { flower })])),
  'stage-mastered-plus-1': A.stage('mastered', { tier: 1 }),
  'stage-mastered-plus-2': A.stage('mastered', { tier: 2 }),
  'stage-mastered-plus-3': A.stage('mastered', { tier: 3 }),
  'stage-refresh': A.stage('refresh'),
  'marker-test': A.test(),
  'marker-final': A.final(),
  'button-training': A.train(),
  'heart-full': A.heart(true),
  'heart-empty': A.heart(false),
  star: A.star(),
  ...Object.fromEntries(A.decorNames.map((name) => [`decor-${name}`, A.decor(name)])),
  'out-of-hearts': A.rest(),
};

for (const [name, svg] of Object.entries(files)) {
  const out = svg.replace(/<svg class="[^"]*"/, '<svg xmlns="http://www.w3.org/2000/svg"')
    .replace(' aria-hidden="true" focusable="false">', `><defs>${A.defs}</defs>`);
  if (/undefined|NaN/.test(out)) throw new Error(`bad markup in ${name}`);
  writeFileSync(new URL(`./${name}.svg`, import.meta.url), out + '\n');
}
const page = new URL('../meadow.html', import.meta.url);
const source = readFileSync(new URL('./art.js', import.meta.url), 'utf8');
const html = readFileSync(page, 'utf8');
if (!/<script id="art">\r?\n/.test(html)) throw new Error('meadow.html lost its <script id="art"> marker');
writeFileSync(page, html.replace(/(<script id="art">\r?\n)[\s\S]*?(<\/script>)/, (_, open, close) => open + source + close));
console.log(`wrote ${Object.keys(files).length} files`);
