import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(GAME, '../..');
const out = path.join(GAME, 'weapons/assets');
await fs.mkdir(out, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const sources = {
    pickaxe: 'games/pizza/raw-assets/models/tools{m}/gltf/pickaxe.gltf',
    sword: 'library3d/files/KayKit_Bits_Bundle2_1.0/KayKit_Bits_Bundle2_1.0/KayKit Fantasy Weapons Bits 1.0/Assets/gltf/sword_A.gltf',
    pistol: 'library3d/files/KayKit_Bits_Bundle1_1.1/Prototype Bits/Assets/gltf/Gun_Pistol.gltf',
};
for (const [name, source] of Object.entries(sources)) {
    await io.write(path.join(out, `${name}.glb`), await io.read(path.join(REPO, source)));
    console.log(`Copied self-contained ${name}.glb`);
}
const clips = path.join(GAME, 'weapons/source');
await fs.mkdir(clips, { recursive: true });
for (const name of ['Sword_Attack', 'Pistol_Shoot', 'Pistol_Idle_Loop']) {
    await fs.copyFile(path.join(REPO, `library3d/animations/quaternius-ual-1/clips/${name}.glb`), path.join(clips, `${name}.glb`));
}
await fs.copyFile(path.join(REPO, 'library3d/animations/quaternius-ual-1/License.txt'), path.join(clips, 'License.txt'));
