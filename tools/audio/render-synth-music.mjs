// render-synth-music.mjs
//
// The race's synth soundtracks (SynthAudio.renderMusic: the race's, the garage's) made off line in Node and written as
// files, so the game loads them (lazily) instead of making them while it runs:
//   public/<game>/audio/music-<track>.mp3      what the game plays
//   games/<game>/raw-assets/audio/music-<track>.ogg   the source kept with the other sounds (npm run audio)
//
//   node tools/audio/render-synth-music.mjs [game=race]
//
// Needs node-web-audio-api (an OfflineAudioContext for Node) and ffmpeg on the PATH. node-web-audio-api is not a
// dependency of the repo: install it anywhere and point WEB_AUDIO_FROM at that folder's package.json, e.g.
//   WEB_AUDIO_FROM=C:/temp/wa/package.json node tools/audio/render-synth-music.mjs

import { build } from 'esbuild';
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { tmpdir } from 'os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const game = process.argv[2] ?? 'race';
const MP3 = { bitrate: '128k' };
const OGG = { quality: '6' };

const require = createRequire(process.env.WEB_AUDIO_FROM ?? import.meta.url);
let webAudio;
try {
    webAudio = require('node-web-audio-api');
} catch {
    console.error('❌ node-web-audio-api not found: npm i node-web-audio-api somewhere, then set WEB_AUDIO_FROM to its package.json');
    process.exit(1);
}
globalThis.OfflineAudioContext = webAudio.OfflineAudioContext;
// (What the module does as it loads, for the page: harmless here, the timers let go.)
globalThis.window ??= { setInterval: (f, t) => setInterval(f, t).unref(), setTimeout: (f, t) => setTimeout(f, t).unref() };

// SynthAudio bundled for Node (Howler stubbed: the music needs none of it).
const work = resolve(tmpdir(), `synth-music-${Date.now()}`);
mkdirSync(work, { recursive: true });
const bundle = resolve(work, 'synth.mjs');
await build({
    entryPoints: [resolve(root, `games/${game}/game/audio/SynthAudio.ts`)],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: bundle,
    logLevel: 'error',
    plugins: [{
        name: 'stub-howler',
        setup(b) {
            b.onResolve({ filter: /^howler$/ }, () => ({ path: 'howler', namespace: 'stub' }));
            b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const Howler = {};', loader: 'js' }));
        },
    }],
});
const { renderMusic } = await import(pathToFileURL(bundle).href);

/** A 16-bit stereo wav of this buffer. */
function wav(buffer) {
    const channels = buffer.numberOfChannels;
    const frames = buffer.length;
    const out = Buffer.alloc(44 + frames * channels * 2);
    out.write('RIFF', 0);
    out.writeUInt32LE(36 + frames * channels * 2, 4);
    out.write('WAVEfmt ', 8);
    out.writeUInt32LE(16, 16);
    out.writeUInt16LE(1, 20);
    out.writeUInt16LE(channels, 22);
    out.writeUInt32LE(buffer.sampleRate, 24);
    out.writeUInt32LE(buffer.sampleRate * channels * 2, 28);
    out.writeUInt16LE(channels * 2, 32);
    out.writeUInt16LE(16, 34);
    out.write('data', 36);
    out.writeUInt32LE(frames * channels * 2, 40);
    const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
    let at = 44;
    for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) {
        out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[c][i])) * 32767), at);
        at += 2;
    }
    return out;
}

const publicAudio = resolve(root, `public/${game}/audio`);
const rawAudio = resolve(root, `games/${game}/raw-assets/audio`);
mkdirSync(publicAudio, { recursive: true });
mkdirSync(rawAudio, { recursive: true });
for (const track of ['race', 'garage']) {
    const { buffer } = await renderMusic(track);
    const source = resolve(work, `${track}.wav`);
    writeFileSync(source, wav(buffer));
    const mp3 = resolve(publicAudio, `music-${track}.mp3`);
    const ogg = resolve(rawAudio, `music-${track}.ogg`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', source, '-codec:a', 'libmp3lame', '-b:a', MP3.bitrate, mp3]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', source, '-codec:a', 'libvorbis', '-q:a', OGG.quality, ogg]);
    console.log(`✅ ${track}: ${buffer.duration.toFixed(1)} s → ${mp3}`);
}
rmSync(work, { recursive: true, force: true });
