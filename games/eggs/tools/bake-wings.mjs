// bake-wings.mjs: the wing stands' wings (game/WingShop.ts). The library's wing icon (Layer Lab's PictoIcon_Wing, a white
// silhouette) painted in each design's colours (a gradient from the root to the tip, a dark outline round it, as the
// UI's icons have), then made a thick 3D piece (tools/models/icon-to-mesh.mjs) into assets/models/wings/<id>.glb.
// One wing per design (the right one: root bottom-left, tip top-right); the game mirrors it for the left.
//   node games/eggs/tools/bake-wings.mjs [--only fire]

import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iconToGlb } from '../../../tools/models/icon-to-mesh.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const icon = path.join(here, '..', '..', '..', 'library3d', '2d', 'ResourcesData', 'Sprites', 'Components', 'Icon_PictoIcons', '512', 'PictoIcon_Wing.Png');
const out = path.join(here, '..', 'assets', 'models', 'wings');

/** Each design: its colours from the root to the tip (two or more), its outline. Same ids as EggsConfig's WINGS. */
const DESIGNS = {
    angel: { colors: ['#d9f0ff', '#ffffff'], line: '#3b5a7a' },
    leaf: { colors: ['#2f9e44', '#c6f26b'], line: '#1d4d22' },
    fairy: { colors: ['#ff7ac8', '#c99bff'], line: '#5a2366' },
    ice: { colors: ['#3fb7ff', '#e8fbff'], line: '#1d4f7a' },
    fire: { colors: ['#e0300f', '#ff8a1a', '#ffd23f'], line: '#5a1608' },
    bat: { colors: ['#3a1a5e', '#a35cff'], line: '#1a0b2b' },
    gold: { colors: ['#d98a00', '#ffd23f', '#fff6c2'], line: '#5a3a00' },
    rainbow: { colors: ['#ff4d6d', '#ffb400', '#ffe94d', '#4ade80', '#3fb7ff', '#a35cff'], line: '#2b1f3d' },
};
/** The outline's width (px, of 512) and the piece's size and thickness (m). */
const LINE = 14, SIZE = 1, THICK = 0.08;

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : undefined;
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));

const { data: mask, info } = await sharp(icon).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask[(y * W + x) * 4 + 3] >= 128;
// (The outline: every clear pixel within LINE of the wing.)
const near = new Uint8Array(W * H);
const disc = [];
for (let dy = -LINE; dy <= LINE; dy++) for (let dx = -LINE; dx <= LINE; dx++) if (dx * dx + dy * dy <= LINE * LINE) disc.push([dx, dy]);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!solid(x, y)) continue;
    // (Only the edge's pixels spread it: the inside is covered anyway.)
    if (solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1)) continue;
    for (const [dx, dy] of disc) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H) near[ny * W + nx] = 1;
    }
}

fs.mkdirSync(out, { recursive: true });
for (const [id, design] of Object.entries(DESIGNS)) {
    if (only && id !== only) continue;
    const stops = design.colors.map(hex);
    const line = hex(design.line);
    const pixels = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        let rgb;
        if (solid(x, y)) {
            // (Root bottom-left to tip top-right, along the diagonal.)
            const t = Math.min(1, Math.max(0, ((x / W) + (1 - y / H)) / 2 - 0.1) / 0.8) * (stops.length - 1);
            const k = Math.min(stops.length - 2, Math.floor(t));
            rgb = stops[k].map((v, c) => Math.round(v + (stops[k + 1][c] - v) * (t - k)));
        } else if (near[y * W + x]) rgb = line;
        else continue;
        pixels[i] = rgb[0]; pixels[i + 1] = rgb[1]; pixels[i + 2] = rgb[2]; pixels[i + 3] = 255;
    }
    const png = path.join(out, `_${id}.png`);
    await sharp(pixels, { raw: { width: W, height: H, channels: 4 } }).png().toFile(png);
    await iconToGlb(png, path.join(out, `${id}.glb`), { size: SIZE, thick: THICK, texture: 256, res: 48 });
    if (!process.argv.includes("--keep")) fs.rmSync(png);
    console.log(`wing: ${id}.glb`);
}
