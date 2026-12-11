// build-audio.mjs: the character package's sounds, from the shared library (library3d/sounds, see sfx/README.md for
// licences) and a few of the other games' own: recorded, realistic ones (footsteps on dirt, stone and water, a body
// landing, real coins, glass, keys, splashes, acid, metal), not UI beeps. Each one-shot: silence trimmed off both ends
// (a late start feels laggy), cut to its longest with a fade, its peak normalised to -1 dB (the catalog's volumes,
// game/CharacterAudio.ts, set the mix), mono ogg. Loops are copied whole (cut, they'd click where they wrap).
// Into assets/audio.
//
//   npm --prefix games/character run assets:audio      (ffmpeg: the repo's @ffmpeg-installer, else on the PATH)
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'assets/audio');
const library = resolve(root, '../../library3d/sounds');
const sfx = resolve(library, 'sfx');
const games = resolve(root, '..');
const installed = resolve(root, '../../node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe');
const FFMPEG = existsSync(installed) ? installed : 'ffmpeg';
await mkdir(output, { recursive: true });

// The UI's own (clicks, the reward's chime) and the music.
for (const [source, target] of [
    ['sfx/factory-games/dig/ui-click-1.ogg', 'click.ogg'],
    ['sfx/factory-games/dig/ui-confirm.ogg', 'reward.ogg'],
]) await copyFile(resolve(library, source), resolve(output, target));
// Wall's original generated loop, copied at authoring time; no runtime dependency on Wall.
await copyFile(resolve(root, '../wall/raw-assets/audio/music.mp3'), resolve(output, 'music.mp3'));

/** [out name, source (library sfx/, or `games:` another game's), longest (s; faded out over its last fifth)]. */
const ONE_SHOTS = [
    // Footsteps: plain, soft ones (the ground, slopes), stone (blocks, platforms), water (wading).
    ...[0, 1, 2, 3, 4].map((i) => [`step-${i}`, `factory-games/bandit/footstep_wood_00${i}.ogg`, 0.3]),
    ...[1, 2, 3].map((i) => [`step-stone-${i - 1}`, `feel-nice-vibrations/impacts/concrete${i}.wav`, 0.25]),
    ['step-water', 'liquid/mwfx_watersplash_small.wav', 0.35],
    // The jump (air off the body), the wings' beat (an air jump with wings on), landings (a body: hard from high).
    ['jump', 'factory-games/ant/whoosh.wav', 0.4],
    ['wings', '../ambient-sounds/mixkit/one-shots/fly-wings-movement-2697.wav', 0.6],
    ['land', 'feel-nice-vibrations/impacts/body2.wav', 0.4],
    ['land-hard', 'ragdoll-impacts/thud1.wav', 0.5],
    ['body', 'feel-nice-vibrations/impacts/body1.wav', 0.5],
    ['bounce', 'ragdoll-impacts/ballimpact1.wav', 0.5],
    // Pickups: by what they are.
    ['coin-0', 'feel-nice-vibrations/objects/coins3.wav', 0.5],
    ['coin-1', 'feel-nice-vibrations/objects/coins4.wav', 0.5],
    ['coin-2', 'feel-nice-vibrations/objects/coin1.wav', 0.6],
    ['gem', 'factory-games/game4/pitched-tapping-glass.wav', 0.4],
    ['keys', 'feel-nice-vibrations/objects/keys1.wav', 0.6],
    ['chest', 'feel-nice-vibrations/impacts/wood2.wav', 0.4],
    ['metal', 'ragdoll-impacts/metal1.wav', 0.5],
    // Pools: splashes, lava's burn and sizzle, poison's acid; the shark's bite.
    ['splash', 'liquid/mwfx_watersplash.wav', 0.9],
    ['splash-small', 'liquid/mwfx_watersplash_small.wav', 0.6],
    ['sizzle', 'liquid/mwfx_acid.wav', 1.4],
    ['burn', 'games:lava/assets/audio/burn.ogg', 0.8],
    ['chomp', 'feel-nice-vibrations/impacts/combatpunch1.wav', 0.4],
    // Rails: on (a clank); vehicles: crashes.
    ['rail', 'ragdoll-impacts/metal2.wav', 0.4],
    ['crash-car', 'feel-nice-vibrations/impacts/carcrash1.wav', 1.2],
    ['crash-bike', 'ragdoll-impacts/metal3.wav', 0.8],
    // A mower's blade through the grass (Mow's).
    ...[1, 2, 3, 4, 5, 6].map((i) => [`cut-${i - 1}`, `games:mow/raw-assets/audio/cut-rustle-${i}.ogg`, 0.4]),
];
/** [out name, source]: loops, whole. */
const LOOPS = [
    ['loop-lava', 'games:restaurant/raw-assets/audio/sizzle-loop.ogg'],
    ['loop-water', 'cleaner/creek-water-loop-small-01.mp3'],
    ['loop-poison', 'cleaner/creek-water-loop-medium-01.mp3'],
];

const source = (file) => file.startsWith('games:') ? resolve(games, file.slice(6)) : resolve(sfx, file);
const trim = 'silenceremove=start_periods=1:start_threshold=-50dB';
/** The loudest sample (dB) of `file` after `filter` (volumedetect reports on stderr). */
function maxVolume(file, filter) {
    const run = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-i', file, '-af', `${filter},volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' });
    const match = /max_volume:\s*(-?[\d.]+) dB/.exec(run.stderr ?? '');
    if (!match) throw new Error(`No level for ${file}: ${run.stderr}`);
    return Number(match[1]);
}

for (const [name, file, longest] of ONE_SHOTS) {
    const from = source(file);
    const shape = [trim, 'areverse', trim, 'areverse', `atrim=0:${longest}`, `afade=t=out:st=${(longest * 0.8).toFixed(3)}:d=${(longest * 0.2).toFixed(3)}`].join(',');
    const gain = -1 - maxVolume(from, shape);
    execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', from, '-af', `${shape},volume=${gain.toFixed(2)}dB`, '-ac', '1', '-c:a', 'libvorbis', '-q:a', '5',
        resolve(output, `${name}.ogg`)]);
    console.log(`${name.padEnd(14)} ${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB  ${file}`);
}
for (const [name, file] of LOOPS) {
    const from = source(file);
    const gain = -1 - maxVolume(from, 'anull');
    execFileSync(FFMPEG, ['-y', '-v', 'error', '-i', from, '-af', `volume=${gain.toFixed(2)}dB`, '-ac', '1', '-c:a', 'libvorbis', '-q:a', '4', resolve(output, `${name}.ogg`)]);
    console.log(`${name.padEnd(14)} loop  ${file}`);
}
console.log('Character audio built into the portable package.');
