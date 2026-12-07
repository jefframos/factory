// build-sounds.mjs: lava's movement and interaction sounds, made from the shared library (library3d/sounds/sfx, see its
// README for licences): footsteps (Kenney's wood, CC0), the landing, the lava's sizzle, a ledge grab, the teleporter's
// whoosh, the wardrobe pad's pop. Each: silence trimmed off both ends (a late start feels laggy), mono ogg, the long ones
// cut short with a fade. Into games/lava/assets/audio.
//
//   node games/lava/tools/build-sounds.mjs        (needs ffmpeg on the PATH)
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SFX = path.resolve(ROOT, '../../library3d/sounds/sfx');
const OUT = path.join(ROOT, 'assets/audio');

/** [out name, library file, longest (s; faded out over its last fifth)]. */
const SOUNDS = [
    ...[0, 1, 2, 3, 4].map((i) => [`step-${i}`, `factory-games/bandit/footstep_wood_00${i}.ogg`, 0.4]),
    ['land', 'feel-demos/bounce/feelbouncelanding.wav', 0.5],
    ['sizzle', 'liquid/mwfx_acid.wav', 1.6],
    ['grab', 'factory-games/hex/grab-1.wav', 0.4],
    ['whoosh', 'factory-games/ant/whoosh.wav', 0.6],
    ['pop', 'feel-nice-vibrations/applicationux/pop1.wav', 0.3],
];

const trim = 'silenceremove=start_periods=1:start_threshold=-50dB';
for (const [name, file, longest] of SOUNDS) {
    const filter = [trim, 'areverse', trim, 'areverse', `atrim=0:${longest}`, `afade=t=out:st=${(longest * 0.8).toFixed(3)}:d=${(longest * 0.2).toFixed(3)}`].join(',');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', path.join(SFX, file), '-af', filter, '-ac', '1', '-c:a', 'libvorbis', '-q:a', '5',
        path.join(OUT, `${name}.ogg`)]);
    console.log(name);
}
