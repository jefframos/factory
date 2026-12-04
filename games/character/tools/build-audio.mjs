import { copyFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'assets/audio');
const library = resolve(root, '../../library3d/sounds');
await mkdir(output, { recursive: true });
for (const [source, target] of [
    ['sfx/factory-games/dig/ui-click-1.ogg', 'click.ogg'],
    ['sfx/factory-games/dig/ui-confirm.ogg', 'reward.ogg'],
    ['sfx/factory-games/down/phasejump1.ogg', 'jump.ogg'],
]) await copyFile(resolve(library, source), resolve(output, target));
// Wall's original generated loop, copied at authoring time; no runtime dependency on Wall.
await copyFile(resolve(root, '../wall/raw-assets/audio/music.mp3'), resolve(output, 'music.mp3'));
console.log('Character audio copied into the portable package.');
