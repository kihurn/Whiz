// Writes the app's logo files from the cheeky logo. Run after build.mjs: node docs/mockups/art/whiz/rig/export-logo.mjs
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const root = new URL('../../../../../', import.meta.url);
const logo = (name) => new URL(`../logo/${name}-cheeky.svg`, import.meta.url);
const png = (name, size) => sharp(readFileSync(logo(name)), { density: 150 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

copyFileSync(logo('tab'), new URL('app/icon.svg', root));
copyFileSync(logo('peek'), new URL('public/mascot/peek.svg', root));
writeFileSync(new URL('app/apple-icon.png', root), await png('icon', 180));
for (const size of [192, 512]) writeFileSync(new URL(`public/mascot/icon-${size}.png`, root), await png('icon', size));

// favicon.ico is a 6-byte header, 16 bytes per image, then the PNGs.
const images = await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png('tab', size) })));
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach(({ size, data }, i) => {
  const at = 6 + 16 * i;
  header.writeUInt8(size, at);
  header.writeUInt8(size, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(data.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
writeFileSync(new URL('app/favicon.ico', root), Buffer.concat([header, ...images.map((image) => image.data)]));
