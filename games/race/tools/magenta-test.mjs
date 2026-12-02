// magenta-test.mjs: a test variation on every vehicle (its whole body magenta, nothing else), to see which cars don't
// take a repaint (too little of them is paint: tools/check-paint.mjs). In data/cars.json, as the editor keeps it; marked
// `test`: never in a race (the game's car test shows them). The editor's Variations tab does the same (Rebake / Remove).
//
//   node games/race/tools/magenta-test.mjs           add it to every vehicle (or put it back as it was)
//   node games/race/tools/magenta-test.mjs --remove  take it off every vehicle

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, '..', 'data', 'cars.json');
const models = path.join(here, '..', '..', '..', 'public', 'race', 'models', 'cars');
const ID = 'magenta-test';
const remove = process.argv.includes('--remove');

const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
data.variations ??= {};
const vehicles = fs.readdirSync(models).filter((name) => name.endsWith('.glb')).map((name) => name.replace(/\.glb$/, '')).sort();
for (const car of vehicles) {
    const list = (data.variations[car] ?? []).filter((variation) => variation.id !== ID);
    if (!remove) list.push({ id: ID, name: 'MAGENTA TEST', test: true, style: { paint: '', decals: [], racing: null, side: null, body: 0xff00ff } });
    if (list.length) data.variations[car] = list;
    else delete data.variations[car];
}
fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
console.log(`${remove ? 'Removed the magenta test from' : 'Added the magenta test to'} ${vehicles.length} vehicles (data/cars.json)`);
