// render-lofi.mjs: a happy, unobtrusive lofi loop, composed and synthesised here (plain JS, no Web Audio) and written
// as an mp3 for any game: games/character/assets/audio/music-lofi.mp3 (the character package's shared sounds).
//
//   node tools/audio/render-lofi.mjs [out.mp3] [--seed 7] [--bpm 78]
//
// 32 bars at 78 bpm (~98 s), seamless: the notes' and the reverb's tails past the end are folded onto the start.
//   bars  0-3   intro: electric piano and crackle, hats coming in (the loop's breath)
//   bars  4-11  groove: kick, snare, swung hats, bass, piano
//   bars 12-19  + a quiet kalimba melody
//   bars 20-23  break: no kick, melody fragments
//   bars 24-31  groove + the melody's second half
// Chords (C major, IV-V-iii-vi): Fmaj9, G9, Em7, Am9. Needs ffmpeg on the PATH.

import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? Number(args.splice(i, 2)[1]) : fallback; };
const SEED = option('--seed', 7);
let seed = SEED;
const BPM = option('--bpm', 78);
const out = resolve(args[0] ?? resolve(root, 'games/character/assets/audio/music-lofi.mp3'));

const SR = 44100, BEAT = 60 / BPM, BAR = 4 * BEAT, BARS = 32, TAIL = 3;
const LOOP = Math.round(BARS * BAR * SR), TOTAL = LOOP + Math.round(TAIL * BAR * SR);
const SWING = 0.58;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const mtof = m => 440 * 2 ** ((m - 69) / 12);
const TAU = Math.PI * 2;

/** A beat position (in beats within the song) with swung eighths, in seconds. */
const at = (bar, beat) => {
    const whole = Math.floor(beat), part = beat - whole;
    const swung = Math.abs(part - 0.5) < 1e-6 ? SWING : Math.abs(part - 0.75) < 1e-6 ? SWING + 0.17 : Math.abs(part - 0.25) < 1e-6 ? 0.27 : part;
    return bar * BAR + (whole + swung) * BEAT + (rnd() - 0.5) * 0.008;
};

const bus = () => [new Float32Array(TOTAL), new Float32Array(TOTAL)];
const keys = bus(), bass = bus(), drums = bus(), melody = bus(), dust = bus();
const duck = new Float32Array(TOTAL).fill(1);
const add = (b, i, v, pan) => {
    if (i < 0 || i >= TOTAL) return;
    const a = (pan + 1) * Math.PI / 4;
    b[0][i] += v * Math.cos(a);
    b[1][i] += v * Math.sin(a);
};

// ---- filters ----
function biquad(type, freq, q = 0.707) {
    const w = TAU * freq / SR, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'low') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; }
    else if (type === 'high') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; }
    else { b0 = alpha; b1 = 0; b2 = -alpha; }
    a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return x => { const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}

// ---- instruments ----
/** Electric piano: FM tine, soft attack, slow decay, a little tape wow; two slightly detuned voices across the stereo. */
function piano(time, midi, dur, vel) {
    const f = mtof(midi), n = Math.floor((dur + 2.2) * SR), start = Math.floor(time * SR);
    for (const [detune, pan, gain] of [[-0.0028, -0.35, 1], [0.0028, 0.35, 0.8]]) {
        let ph = 0;
        for (let i = 0; i < n; i++) {
            const t = i / SR;
            const wow = 1 + 0.0018 * Math.sin(TAU * 0.42 * (time + t)) + detune;
            ph += TAU * f * wow / SR;
            const env = Math.min(1, t / 0.006) * Math.exp(-t * 1.5) * (t > dur ? Math.exp(-(t - dur) * 7) : 1);
            const index = (1.1 * Math.exp(-t * 5) + 0.22) * vel;
            const s = Math.sin(ph + index * Math.sin(ph)) + 0.1 * Math.sin(14 * ph) * Math.exp(-t * 28);
            add(keys, start + i, s * env * vel * 0.085 * gain, pan);
        }
    }
}

/** Round bass: sine with a touch of second harmonic, plucked then held. */
function bassNote(time, midi, dur, vel) {
    const f = mtof(midi), n = Math.floor((dur + 0.2) * SR), start = Math.floor(time * SR);
    let ph = 0;
    for (let i = 0; i < n; i++) {
        const t = i / SR;
        ph += TAU * f / SR;
        const env = Math.min(1, t / 0.01) * (0.55 + 0.45 * Math.exp(-t * 3)) * (t > dur ? Math.exp(-(t - dur) * 30) : 1);
        const s = Math.tanh(1.4 * (Math.sin(ph) + 0.22 * Math.sin(2 * ph)));
        add(bass, start + i, s * env * vel * 0.3, 0);
    }
}

/** Kalimba: a sine with its bright partials ringing out quickly. */
function kalimba(time, midi, vel) {
    const f = mtof(midi), n = Math.floor(2.2 * SR), start = Math.floor(time * SR), pan = (rnd() - 0.5) * 0.5;
    let ph = 0;
    for (let i = 0; i < n; i++) {
        const t = i / SR;
        ph += TAU * f / SR;
        const s = Math.sin(ph) * Math.exp(-t * 2.6) + 0.32 * Math.sin(3 * ph) * Math.exp(-t * 9) + 0.12 * Math.sin(5.4 * ph) * Math.exp(-t * 22);
        add(melody, start + i, s * Math.min(1, t / 0.002) * vel * 0.07, pan);
    }
}

function kick(time, vel) {
    const n = Math.floor(0.5 * SR), start = Math.floor(time * SR);
    let ph = 0;
    for (let i = 0; i < n; i++) {
        const t = i / SR;
        ph += TAU * (48 + 70 * Math.exp(-t * 32)) / SR;
        const s = Math.sin(ph) * Math.exp(-t * 6.5) * Math.min(1, t / 0.002) + (rnd() - 0.5) * Math.exp(-t * 350) * 0.15;
        add(drums, start + i, s * vel * 0.55, 0);
        // (The other parts dip under the kick a little.)
        if (start + i < TOTAL) duck[start + i] = Math.min(duck[start + i], 1 - 0.32 * Math.exp(-t * 9) * vel);
    }
}

function snare(time, vel) {
    const n = Math.floor(0.35 * SR), start = Math.floor(time * SR), band = biquad('band', 1700, 0.7), low = biquad('low', 4500);
    for (let i = 0; i < n; i++) {
        const t = i / SR;
        const s = band(rnd() * 2 - 1) * Math.exp(-t * 16) * 1.6 + 0.35 * Math.sin(TAU * 185 * t) * Math.exp(-t * 28);
        add(drums, start + i, low(s) * vel * 0.3, 0.08);
    }
}

function hat(time, vel, open = false) {
    const n = Math.floor((open ? 0.4 : 0.08) * SR), start = Math.floor(time * SR), high = biquad('high', 7200), low = biquad('low', 11000);
    for (let i = 0; i < n; i++) {
        const t = i / SR;
        add(drums, start + i, low(high(rnd() * 2 - 1)) * Math.exp(-t * (open ? 10 : 55)) * vel * 0.085, -0.25);
    }
}

// ---- the song ----
const CHORDS = [
    { bass: 41, notes: [57, 60, 64, 67] },   // Fmaj9 (F; A C E G)
    { bass: 43, notes: [59, 62, 65, 69] },   // G9    (G; B D F A)
    { bass: 40, notes: [59, 62, 64, 67] },   // Em7   (E; B D E G)
    { bass: 45, notes: [60, 64, 67, 71] },   // Am9   (A; C E G B)
];
const PIANO = [
    [[0, 1.4], [1.5, 0.9], [3, 0.8]],
    [[0, 1.8], [2.5, 1.2]],
    [[0, 1.4], [1.5, 0.5], [2.5, 1.2]],
    [[0, 2.4], [3.5, 0.4]],
];
const MELODY_A = [ // [bar in phrase, beat, midi, velocity]
    [0, 0.5, 76, 0.8], [0, 1.5, 79, 0.6], [0, 2, 81, 0.75],
    [1, 0.5, 79, 0.6], [1, 1, 76, 0.7], [1, 2.5, 74, 0.7],
    [2, 0.5, 76, 0.7], [2, 1.5, 74, 0.55], [2, 2, 71, 0.7],
    [3, 0.5, 72, 0.7], [3, 1.5, 76, 0.55], [3, 2, 69, 0.75],
];
const MELODY_B = [
    [0, 0.5, 81, 0.7], [0, 1, 79, 0.55], [0, 1.5, 76, 0.7], [0, 3, 74, 0.5],
    [1, 0.5, 74, 0.65], [1, 1, 76, 0.55], [1, 2, 79, 0.7],
    [2, 0.5, 79, 0.6], [2, 1.5, 76, 0.65], [2, 2.5, 74, 0.55],
    [3, 0.5, 72, 0.7], [3, 2, 76, 0.6], [3, 3, 72, 0.5],
];

for (let bar = 0; bar < BARS; bar++) {
    const chord = CHORDS[bar % 4];
    const intro = bar < 4, brk = bar >= 20 && bar < 24;
    // piano: a little strum, each note its own touch
    for (const [beat, len] of PIANO[(bar + Math.floor(bar / 8)) % 4]) {
        const time = at(bar, beat);
        chord.notes.forEach((midi, i) => piano(time + i * (0.008 + rnd() * 0.01), midi, len * BEAT, (intro ? 0.7 : 0.82) * (0.85 + rnd() * 0.15)));
    }
    // bass (not in the intro)
    if (!intro) {
        const next = CHORDS[(bar + 1) % 4].bass;
        bassNote(at(bar, 0), chord.bass, 1.4 * BEAT, 0.9);
        bassNote(at(bar, 2.5), chord.bass, 0.35 * BEAT, 0.7);
        bassNote(at(bar, 3), chord.bass + (bar % 2 ? 7 : 12), 0.4 * BEAT, 0.6);
        if (bar % 4 === 3) bassNote(at(bar, 3.5), next + (next > chord.bass ? -1 : 1), 0.4 * BEAT, 0.6);
    }
    // drums
    if (!intro || bar >= 2) {
        for (let e = 0; e < 8; e++) {
            const beat = e / 2;
            const vel = (e % 2 ? 0.45 : 0.8) * (0.8 + rnd() * 0.3) * (intro ? 0.6 : 1);
            hat(at(bar, beat), vel, !intro && !brk && e === 7 && bar % 4 === 3);
        }
    }
    if (!intro && !brk) {
        kick(at(bar, 0), 1);
        kick(at(bar, 2.5), 0.8);
        if (bar % 2 === 1) kick(at(bar, 2.75), 0.55);
        snare(at(bar, 1), 0.85);
        snare(at(bar, 3), 0.9);
        if (bar % 4 === 2) snare(at(bar, 3.75), 0.25);
    } else if (brk) {
        snare(at(bar, 3), 0.5);
    }
    // melody: A over bars 12-19, fragments in the break, B over 24-31
    const phrase = (bar - 12) % 4;
    if (bar >= 12 && bar < 20) for (const [b, beat, midi, v] of MELODY_A) if (b === phrase) kalimba(at(bar, beat), midi + (bar >= 16 && b === 3 ? 0 : 0), v);
    if (brk && bar % 2 === 1) for (const [b, beat, midi, v] of MELODY_A) if (b === (bar - 20) % 4 && beat < 2) kalimba(at(bar, beat), midi, v * 0.7);
    if (bar >= 24) for (const [b, beat, midi, v] of MELODY_B) if (b === (bar - 24) % 4) kalimba(at(bar, beat), midi, v);
}

// ---- vinyl: a low hiss and sparse crackle ----
{
    const hiss = biquad('low', 3000), crack = biquad('band', 2500, 1.2);
    let pop = 0;
    for (let i = 0; i < TOTAL; i++) {
        if (rnd() < 0.00012) pop = (0.3 + rnd() * 0.7) * (rnd() < 0.5 ? -1 : 1);
        const c = crack(pop);
        pop *= 0.6;
        const h = hiss(rnd() * 2 - 1) * 0.006;
        dust[0][i] += h + c * 0.02;
        dust[1][i] += h * 0.9 + c * 0.017;
    }
}

// ---- reverb (a small Freeverb) on the piano and the melody ----
function reverb(input, offset) {
    const combs = [1116, 1188, 1277, 1356, 1422, 1491].map(n => ({ buf: new Float32Array(n + offset), i: 0, store: 0 }));
    const passes = [556, 441, 341].map(n => ({ buf: new Float32Array(n + offset), i: 0 }));
    const out = new Float32Array(TOTAL);
    for (let i = 0; i < TOTAL; i++) {
        const x = input[i] * 0.03;
        let y = 0;
        for (const c of combs) {
            const o = c.buf[c.i];
            c.store = o * 0.72 + c.store * 0.28;
            c.buf[c.i] = x + c.store * 0.84;
            c.i = (c.i + 1) % c.buf.length;
            y += o;
        }
        for (const a of passes) {
            const o = a.buf[a.i];
            a.buf[a.i] = y + o * 0.5;
            a.i = (a.i + 1) % a.buf.length;
            y = o - y;
        }
        out[i] = y;
    }
    return out;
}
const send = [new Float32Array(TOTAL), new Float32Array(TOTAL)];
for (let i = 0; i < TOTAL; i++) {
    send[0][i] = keys[0][i] * 0.5 + melody[0][i] * 0.9;
    send[1][i] = keys[1][i] * 0.5 + melody[1][i] * 0.9;
}
const wet = [reverb(send[0], 0), reverb(send[1], 23)];

// ---- mix, folded into a loop, warmed and levelled ----
const mix = [new Float32Array(TOTAL), new Float32Array(TOTAL)];
for (let ch = 0; ch < 2; ch++) {
    const bassLow = biquad('low', 900);
    for (let i = 0; i < TOTAL; i++) {
        const d = duck[i];
        mix[ch][i] = (keys[ch][i] * d + bassLow(bass[ch][i]) * d + melody[ch][i] * d + wet[ch][i] * 0.9 * d) + drums[ch][i] + dust[ch][i];
    }
}
const loop = [new Float32Array(LOOP), new Float32Array(LOOP)];
for (let ch = 0; ch < 2; ch++) {
    for (let i = 0; i < TOTAL; i++) loop[ch][i % LOOP] += mix[ch][i];
    const warm1 = biquad('low', 7500), warm2 = biquad('low', 9000), clean = biquad('high', 30);
    // (Run twice so the filters' state is the loop's own at its start.)
    for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < LOOP; i++) {
            const y = clean(warm2(warm1(loop[ch][i])));
            if (pass === 1) loop[ch][i] = y;
        }
    }
}
let sum = 0;
for (let i = 0; i < LOOP; i++) sum += loop[0][i] ** 2 + loop[1][i] ** 2;
const rms = Math.sqrt(sum / (LOOP * 2));
const gain = 0.11 / rms; // ~ -19 dBFS RMS: background music, under the game's sounds
for (let ch = 0; ch < 2; ch++) for (let i = 0; i < LOOP; i++) loop[ch][i] = Math.tanh(loop[ch][i] * gain * 1.1) / 1.1;

// ---- wav → mp3 ----
const work = resolve(tmpdir(), `lofi-${Date.now()}`);
mkdirSync(work, { recursive: true });
const wav = resolve(work, 'lofi.wav');
const data = Buffer.alloc(44 + LOOP * 4);
data.write('RIFF', 0); data.writeUInt32LE(36 + LOOP * 4, 4); data.write('WAVE', 8); data.write('fmt ', 12);
data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22); data.writeUInt32LE(SR, 24);
data.writeUInt32LE(SR * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(LOOP * 4, 40);
for (let i = 0; i < LOOP; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, loop[0][i])) * 32767), 44 + i * 4);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, loop[1][i])) * 32767), 46 + i * 4);
}
writeFileSync(wav, data);
mkdirSync(dirname(out), { recursive: true });
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '112k', out]);
rmSync(work, { recursive: true, force: true });
console.log(`Lofi: ${out} (${(LOOP / SR).toFixed(1)} s, ${BPM} bpm, seed ${SEED})`);
