// bake-icons.mjs: every icon (PNG) in a folder, and in its subfolders, made a thick 3D piece (icon-to-mesh.mjs), one GLB
// each, named as the icon, all into one out folder. Rebake with other options to compare.
//
//   node tools/models/bake-icons.mjs <icons folder> <out folder> [icon-to-mesh options, for all] [--only a,b]
//   node tools/models/bake-icons.mjs games/character/raw-assets/economy-icons games/character/assets/models/economy
//
// Each folder's own icons.json (optional) gives its icons' options: "*" for all of that folder's, then each icon's
// ({ "*": { "stroke": "black" }, "coin": { "thick": 0.16 } }); the command line's go over them, for every icon (so
// `--stroke edge` restrokes every folder). --only: just these icons (names, no .png).
import fs from 'node:fs/promises';
import path from 'node:path';
import { iconToGlb, parseOption } from './icon-to-mesh.mjs';

const args = process.argv.slice(2);
const folders = [];
const overrides = {};
let only;
for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--lit') overrides.lit = true;
    else if (arg === '--single') overrides.single = true;
    else if (arg === '--only') only = new Set(args[++i].split(','));
    else if (arg.startsWith('--')) overrides[arg.slice(2)] = parseOption(args[++i]);
    else folders.push(arg);
}
if (folders.length !== 2) {
    console.log('node tools/models/bake-icons.mjs <icons folder> <out folder> [--stroke body|black|edge] [--thick 0.18] [--shade 0.75] ... [--only a,b]');
    process.exit(1);
}
const [input, output] = folders;

/** Every icon under `folder` (its subfolders too): name -> { png, options (its folder's "*", then its own) }. */
async function collect(folder, icons = new Map()) {
    const entries = await fs.readdir(folder, { withFileTypes: true });
    const settings = await fs.readFile(path.join(folder, 'icons.json'), 'utf8').then(JSON.parse, () => ({}));
    for (const entry of entries) {
        if (entry.isDirectory()) { await collect(path.join(folder, entry.name), icons); continue; }
        if (!entry.name.toLowerCase().endsWith('.png')) continue;
        const name = path.basename(entry.name, path.extname(entry.name));
        const png = path.join(folder, entry.name);
        if (icons.has(name)) throw new Error(`Two icons named ${name}: ${icons.get(name).png} and ${png}`);
        icons.set(name, { png, options: { ...settings['*'], ...settings[name] } });
    }
    return icons;
}

const icons = await collect(input);
if (only) for (const name of only) if (!icons.has(name)) throw new Error(`--only ${name}: no ${name}.png under ${input}`);
await fs.mkdir(output, { recursive: true });
let baked = 0;
for (const name of [...icons.keys()].sort()) {
    if (only && !only.has(name)) continue;
    const { png, options } = icons.get(name);
    const used = { ...options, ...overrides };
    const made = await iconToGlb(png, path.join(output, `${name}.glb`), used);
    console.log(`${name} (${path.relative(input, path.dirname(png)) || '.'}, stroke ${used.stroke ?? 'body'}): ${made.width.toFixed(2)} x ${made.height.toFixed(2)} m, ${made.triangles} triangles`);
    baked++;
}
console.log(`${baked} baked to ${output}${Object.keys(overrides).length ? ` (for all: ${JSON.stringify(overrides)})` : ''}`);
