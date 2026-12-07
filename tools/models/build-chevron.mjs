// build-chevron.mjs: the way-sign chevron (core/three/Chevrons.ts): a ">" drawn white with a thick black outline and round
// ends (the game items' look), made a thick 3D piece the way the pickups are (icon-to-mesh.mjs). White so a game tints it
// (its material's colour multiplies the white; the black line stays black). Points +x, faces +z, 1 m tall.
//
//   node tools/models/build-chevron.mjs
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { iconToGlb } from './icon-to-mesh.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'core/three/assets/chevron.glb');

const chevron = 'M 70 60 L 186 256 L 70 452';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
  <path d="${chevron}" fill="none" stroke="#000" stroke-width="150" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${chevron}" fill="none" stroke="#fff" stroke-width="96" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'chevron-'));
const png = path.join(temp, 'chevron.png');
await sharp(Buffer.from(svg)).png().toFile(png);
await iconToGlb(png, OUT, { size: 1, thick: 0.16, texture: 128 });
await fs.rm(temp, { recursive: true, force: true });
console.log('chevron', OUT);
