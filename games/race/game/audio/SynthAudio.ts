// SynthAudio.ts
//
// The race's sound, all synthesized (Web Audio, no files), through Howler's context and master (its mute holds):
//  - the effects: soft synth blips for the buttons, chimes for coins, a zap and a roar for the nitro, a crunchy thump for a
//    knock, a two-tone alarm for low gas, a rising arpeggio for a boost pad... (CleanAudio's names played here, and the
//    race's own);
//  - the player's engine, live (detuned saws and a sub through a resonant low-pass, up through the gears with the speed,
//    brighter on nitro; the tyres; a squeal while it skids), fading out when the race stops asking for it;
//  - the music: synthwave tracks (the race's driving, the garage's dreamy: drums, a rolling bass, pads, an arpeggio through
//    an echo, a lead), made here once (renderMusic) and kept as mp3s in the audio folder (music-race, music-garage:
//    tools/audio/render-synth-music.mjs); loaded when first wanted, looped after their intro, crossfaded when the scene
//    changes. (A file that won't load: the track made here instead.)
// Every part has its switch (SYNTH: the debug panel's Sound).

import { Howler } from 'howler';

/** On (off: CleanAudio's files, as before); the music, the engine, the squeal, the low-gas alarm; how loud each. */
export const SYNTH = { on: true, music: true, engine: true, skid: true, alarm: true, tunnel: true, tunnelVolume: 0.22, musicVolume: 0.42, sfxVolume: 0.6, engineVolume: 0.9 };

export type Track = 'race' | 'garage';

/** The race's own effects, beside CleanAudio's. */
export type SynthName =
    | 'tap' | 'pop' | 'sparkle' | 'coins' | 'cash' | 'win' | 'complete' | 'error' | 'whoosh' | 'glass' | 'bubble' | 'splat' | 'drops' | 'doorRoll' | 'doorShut' | 'engine'
    | 'nitro' | 'crash' | 'knock' | 'lowFuel' | 'fuel' | 'boost' | 'magnet' | 'nitroCan' | 'coin' | 'pass' | 'tunnel';

const note = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// ---------------------------------------------------------------- voices

interface Tone {
    at: number;
    dur: number;
    vol: number;
    from: number;
    to?: number;
    /** The pitch's glide (s; the whole sound if none). */
    glide?: number;
    type?: OscillatorType;
    attack?: number;
    /** Held at full till here (s from the start), then let go. */
    hold?: number;
    detune?: number;
    cutoff?: number;
    cutoffTo?: number;
    q?: number;
    filter?: BiquadFilterType;
    /** Vibrato: how fast, how deep (cents). */
    vibrato?: [number, number];
}

function tone(c: BaseAudioContext, out: AudioNode, o: Tone): void {
    const t = o.at;
    const osc = c.createOscillator();
    osc.type = o.type ?? 'square';
    osc.frequency.setValueAtTime(o.from, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide ?? o.dur));
    if (o.detune) osc.detune.value = o.detune;
    const g = c.createGain();
    const attack = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol, t + attack);
    if (o.hold) g.gain.setValueAtTime(o.vol, t + Math.max(attack, o.hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    let node: AudioNode = osc;
    if (o.cutoff) {
        const f = c.createBiquadFilter();
        f.type = o.filter ?? 'lowpass';
        f.frequency.setValueAtTime(o.cutoff, t);
        if (o.cutoffTo) f.frequency.exponentialRampToValueAtTime(o.cutoffTo, t + o.dur);
        f.Q.value = o.q ?? 0.8;
        osc.connect(f);
        node = f;
    }
    const sources: OscillatorNode[] = [osc];
    if (o.vibrato) {
        const lfo = c.createOscillator();
        lfo.frequency.value = o.vibrato[0];
        const depth = c.createGain();
        depth.gain.value = o.vibrato[1];
        lfo.connect(depth).connect(osc.detune);
        sources.push(lfo);
    }
    node.connect(g).connect(out);
    for (const source of sources) {
        source.start(t);
        source.stop(t + o.dur + 0.05);
    }
}

interface Hiss {
    at: number;
    dur: number;
    vol: number;
    from: number;
    to?: number;
    filter?: BiquadFilterType;
    q?: number;
    attack?: number;
}

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseOf(c: BaseAudioContext): AudioBuffer {
    let buffer = noises.get(c);
    if (!buffer) {
        buffer = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        noises.set(c, buffer);
    }
    return buffer;
}

function hiss(c: BaseAudioContext, out: AudioNode, o: Hiss): void {
    const t = o.at;
    const source = c.createBufferSource();
    source.buffer = noiseOf(c);
    const f = c.createBiquadFilter();
    f.type = o.filter ?? 'lowpass';
    f.frequency.setValueAtTime(o.from, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
    f.Q.value = o.q ?? 0.8;
    const g = c.createGain();
    const attack = o.attack ?? 0.003;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    source.connect(f).connect(g).connect(out);
    source.start(t, Math.random() * Math.max(0, 3.9 - o.dur));
    source.stop(t + o.dur + 0.05);
}

/** An echo (a delay feeding back through a low-pass) into `out`: its input. */
function echo(c: BaseAudioContext, out: AudioNode, time: number, feedback: number, wet: number): AudioNode {
    const input = c.createGain();
    const delay = c.createDelay(2);
    delay.delayTime.value = time;
    const back = c.createGain();
    back.gain.value = feedback;
    const tone = c.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2600;
    const level = c.createGain();
    level.gain.value = wet;
    input.connect(delay).connect(tone).connect(back).connect(delay);
    tone.connect(level).connect(out);
    input.connect(out);
    return input;
}

// ---------------------------------------------------------------- the buses

let ctx: AudioContext | null = null;
let sfxBus: GainNode;
let sfxEcho: AudioNode;
let musicBus: GainNode;
let engineBus: GainNode;
let musicMuted = false;
let sfxMuted = false;

function audio(): AudioContext | null {
    const c = (Howler as unknown as { ctx?: AudioContext }).ctx;
    if (!c) return null;
    if (c !== ctx) {
        // (A new context (Howler made one): what played on the old one went with it.)
        if (ctx) {
            playing = null;
            engine = null;
        }
        ctx = c;
        const master = ((Howler as unknown as { masterGain?: GainNode }).masterGain ?? c.destination) as AudioNode;
        sfxBus = c.createGain();
        sfxBus.gain.value = SYNTH.sfxVolume;
        sfxBus.connect(master);
        sfxEcho = echo(c, sfxBus, 0.16, 0.3, 0.35);
        musicBus = c.createGain();
        musicBus.gain.value = musicMuted ? 0 : SYNTH.musicVolume;
        musicBus.connect(master);
        engineBus = c.createGain();
        engineBus.gain.value = SYNTH.engineVolume;
        engineBus.connect(master);
    }
    return ctx;
}

// ---------------------------------------------------------------- the effects

let coinStep = 0;
let coinAt = -10;
let alarmAt = -10;

function effect(c: AudioContext, name: SynthName, loud: number, p: number): void {
    const t = c.currentTime + 0.005;
    const out = sfxBus;
    const wet = sfxEcho;
    const v = (x: number) => x * loud;
    const arp = (notes: number[], step: number, o: Partial<Tone>, into: AudioNode = wet) =>
        notes.forEach((m, k) => tone(c, into, { at: t + k * step, dur: 0.14, vol: v(0.1), from: note(m) * p, ...o }));
    switch (name) {
        case 'tap':
            tone(c, out, { at: t, dur: 0.09, vol: v(0.16), from: note(84) * p, type: 'triangle', cutoff: 2400 });
            tone(c, out, { at: t, dur: 0.05, vol: v(0.05), from: note(96) * p, type: 'sine' });
            break;
        case 'pop':
            tone(c, wet, { at: t, dur: 0.11, vol: v(0.22), from: 620 * p, to: 300 * p, type: 'triangle' });
            break;
        case 'sparkle':
            arp([88, 91, 95, 100], 0.045, { type: 'sine', dur: 0.25, vol: v(0.1) });
            break;
        case 'coins':
            arp([83, 88], 0.07, { type: 'square', cutoff: 3200, vol: v(0.08) });
            break;
        case 'cash':
            arp([84, 88, 91, 96], 0.05, { type: 'square', cutoff: 4000, vol: v(0.07) });
            break;
        case 'coin': {
            // (A run of coins climbs the scale.)
            coinStep = c.currentTime - coinAt < 0.45 ? Math.min(coinStep + 1, 9) : 0;
            coinAt = c.currentTime;
            const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
            const base = 84 + scale[coinStep];
            arp([base, base + 7], 0.05, { type: 'square', cutoff: 5000, vol: v(0.06), dur: 0.12 });
            break;
        }
        case 'win':
            arp([69, 72, 76, 81, 84, 88], 0.09, { type: 'sawtooth', cutoff: 2600, vol: v(0.08), dur: 0.3 });
            for (const m of [57, 64, 69, 72]) for (const d of [-9, 9]) tone(c, wet, { at: t, dur: 1.8, vol: v(0.035), from: note(m) * p, type: 'sawtooth', detune: d, cutoff: 1500, attack: 0.06, hold: 0.9 });
            break;
        case 'complete':
            arp([69, 72, 76, 79], 0.1, { type: 'sawtooth', cutoff: 2200, vol: v(0.08), dur: 0.3 });
            break;
        case 'error':
            arp([52, 47], 0.12, { type: 'square', cutoff: 1200, vol: v(0.1), dur: 0.18 }, out);
            break;
        case 'whoosh':
            hiss(c, out, { at: t, dur: 0.45, vol: v(0.2), from: 400 * p, to: 3200 * p, filter: 'bandpass', q: 1.3, attack: 0.15 });
            break;
        case 'glass':
            tone(c, wet, { at: t, dur: 0.3, vol: v(0.05), from: note(100) * p, type: 'sine' });
            break;
        case 'bubble':
            tone(c, out, { at: t, dur: 0.08, vol: v(0.1), from: 300 * p, to: 900 * p, type: 'sine' });
            break;
        case 'splat':
            hiss(c, out, { at: t, dur: 0.15, vol: v(0.25), from: 900, to: 200 });
            break;
        case 'drops':
            for (let k = 0; k < 3; k++) tone(c, out, { at: t + k * 0.07 + Math.random() * 0.03, dur: 0.07, vol: v(0.08), from: (350 + Math.random() * 200) * p, to: 1000 * p, type: 'sine' });
            break;
        case 'doorRoll':
            hiss(c, out, { at: t, dur: 1.3, vol: v(0.22), from: 320, attack: 0.2 });
            tone(c, out, { at: t, dur: 1.3, vol: v(0.05), from: 45, type: 'sawtooth', cutoff: 220, attack: 0.2, hold: 1 });
            break;
        case 'doorShut':
            tone(c, out, { at: t, dur: 0.28, vol: v(0.5), from: 110, to: 40, type: 'sine' });
            hiss(c, out, { at: t, dur: 0.14, vol: v(0.25), from: 700 });
            break;
        case 'engine':
            // (A soft low rev: the engine's voice, a sawtooth and its fifth through a low-pass, up and back down.)
            for (const [mult, type, vol] of [[1, 'sawtooth', 0.05], [1.5, 'triangle', 0.018]] as [number, OscillatorType, number][]) {
                tone(c, out, { at: t, dur: 0.5, vol: v(vol), from: 55 * mult * p, to: 90 * mult * p, glide: 0.35, type, cutoff: 450, cutoffTo: 800, attack: 0.08 });
                tone(c, out, { at: t + 0.4, dur: 0.6, vol: v(vol * 0.8), from: 90 * mult * p, to: 60 * mult * p, type, cutoff: 700, cutoffTo: 380, attack: 0.05 });
            }
            break;
        case 'nitro':
            hiss(c, out, { at: t, dur: 1.1, vol: v(0.28), from: 300, to: 2600, filter: 'bandpass', q: 0.9, attack: 0.05 });
            tone(c, wet, { at: t, dur: 0.7, vol: v(0.11), from: 110 * p, to: 440 * p, type: 'sawtooth', cutoff: 600, cutoffTo: 4200, q: 6 });
            tone(c, out, { at: t, dur: 0.6, vol: v(0.22), from: 55 * p, to: 110 * p, type: 'sine' });
            break;
        case 'boost':
            arp([64, 71, 76, 83], 0.04, { type: 'sawtooth', cutoff: 3000, vol: v(0.08) });
            hiss(c, out, { at: t, dur: 0.35, vol: v(0.15), from: 800, to: 4000, filter: 'bandpass', q: 1.2, attack: 0.08 });
            break;
        case 'crash':
            tone(c, out, { at: t, dur: 0.32, vol: v(0.6), from: 140, to: 38, type: 'sine' });
            hiss(c, out, { at: t, dur: 0.35, vol: v(0.4), from: 2600, to: 300 });
            for (const d of [-30, 30]) tone(c, out, { at: t, dur: 0.22, vol: v(0.1), from: 220 * p, to: 90 * p, type: 'square', detune: d, cutoff: 1600 });
            break;
        case 'knock':
            tone(c, out, { at: t, dur: 0.2, vol: v(0.38), from: 160, to: 50, type: 'sine' });
            hiss(c, out, { at: t, dur: 0.16, vol: v(0.22), from: 2200, to: 400 });
            tone(c, out, { at: t, dur: 0.12, vol: v(0.06), from: 260 * p, to: 130 * p, type: 'square', cutoff: 1400 });
            break;
        case 'lowFuel':
            arp([81, 76, 81, 76], 0.16, { type: 'square', cutoff: 2200, vol: v(0.08), dur: 0.14 }, out);
            break;
        case 'fuel':
            tone(c, out, { at: t, dur: 0.1, vol: v(0.14), from: 180 * p, to: 420 * p, type: 'triangle' });
            tone(c, wet, { at: t + 0.08, dur: 0.12, vol: v(0.12), from: 240 * p, to: 560 * p, type: 'triangle' });
            break;
        case 'nitroCan':
            tone(c, wet, { at: t, dur: 0.12, vol: v(0.1), from: 600 * p, to: 1800 * p, type: 'sawtooth', cutoff: 3500 });
            tone(c, wet, { at: t + 0.06, dur: 0.1, vol: v(0.06), from: note(88) * p, type: 'square', cutoff: 4000 });
            break;
        case 'magnet':
            tone(c, wet, { at: t, dur: 0.35, vol: v(0.1), from: 300 * p, to: 1200 * p, type: 'sine', vibrato: [18, 60] });
            arp([64, 76], 0.08, { type: 'square', cutoff: 2600, vol: v(0.06) });
            break;
        case 'tunnel':
            // (Into a wind tunnel: a gust rising, a low swell under it.)
            hiss(c, out, { at: t, dur: 0.9, vol: v(0.3), from: 250, to: 2800, filter: 'bandpass', q: 1.1, attack: 0.2 });
            tone(c, wet, { at: t, dur: 0.8, vol: v(0.08), from: 90, to: 260, type: 'sawtooth', cutoff: 500, cutoffTo: 1800, q: 5, attack: 0.15 });
            break;
        case 'pass':
            arp([79, 84], 0.06, { type: 'sawtooth', cutoff: 3500, vol: v(0.07) });
            hiss(c, out, { at: t, dur: 0.3, vol: v(0.1), from: 600, to: 3000, filter: 'bandpass', q: 1.2, attack: 0.1 });
            break;
    }
}

// ---------------------------------------------------------------- the engine

/**
 * The ufo game's car engine (games/ufo CarEngine: the mow game's traffic voice): a smooth low engine, a sawtooth and a fifth
 * above through a low-pass, a slight wobble, its tyres on the road (low noise), following its speed; quiet. Plus the
 * squeal while it skids (its own switch).
 */
const ENGINE = { glide: 0.25, pitch: { idle: 55, full: 95 }, cutoff: { idle: 380, full: 1000 }, volume: { idle: 0.035, full: 0.06 }, tyres: { idle: 0, full: 0.09 }, boost: 1.1 };
const lerp = (range: { idle: number; full: number }, k: number) => range.idle + (range.full - range.idle) * k;

class Engine {
    private readonly out: GainNode;
    private readonly level: GainNode;
    private readonly tyres: GainNode;
    private readonly filter: BiquadFilterNode;
    private readonly saw: OscillatorNode;
    private readonly fifth: OscillatorNode;
    private readonly squeal: GainNode;
    private readonly squealTone: BiquadFilterNode;
    /** The wind in a tunnel: noise through a band that sweeps, a slow howl. */
    private readonly wind: GainNode;
    private readonly windTone: BiquadFilterNode;
    private readonly sources: AudioScheduledSourceNode[];

    public constructor(private readonly c: AudioContext, destination: AudioNode) {
        this.out = c.createGain();
        this.out.gain.value = 0;
        this.out.gain.setTargetAtTime(1, c.currentTime, 0.1);
        this.out.connect(destination);
        this.level = c.createGain();
        this.level.gain.value = ENGINE.volume.idle;
        this.level.connect(this.out);
        this.filter = c.createBiquadFilter();
        this.filter.type = 'lowpass';
        this.filter.frequency.value = ENGINE.cutoff.idle;
        this.filter.Q.value = 0.9;
        this.filter.connect(this.level);
        this.saw = c.createOscillator();
        this.saw.type = 'sawtooth';
        this.saw.frequency.value = ENGINE.pitch.idle;
        this.fifth = c.createOscillator();
        this.fifth.type = 'triangle';
        this.fifth.frequency.value = ENGINE.pitch.idle * 1.5;
        this.saw.connect(this.filter);
        const fifthLevel = c.createGain();
        fifthLevel.gain.value = 0.3;
        this.fifth.connect(fifthLevel).connect(this.filter);
        const wobble = c.createOscillator();
        wobble.frequency.value = 3 + Math.random() * 2;
        const wobbleDepth = c.createGain();
        wobbleDepth.gain.value = 2;
        wobble.connect(wobbleDepth).connect(this.saw.frequency);
        const road = c.createBufferSource();
        road.buffer = noiseOf(c);
        road.loop = true;
        road.loopStart = Math.random();
        const roadTone = c.createBiquadFilter();
        roadTone.type = 'lowpass';
        roadTone.frequency.value = 520;
        roadTone.Q.value = 0.7;
        this.tyres = c.createGain();
        this.tyres.gain.value = 0;
        road.connect(roadTone).connect(this.tyres).connect(this.out);
        // (The squeal: a narrow band of noise, high.)
        const screech = c.createBufferSource();
        screech.buffer = noiseOf(c);
        screech.loop = true;
        screech.loopStart = 0.7;
        this.squealTone = c.createBiquadFilter();
        this.squealTone.type = 'bandpass';
        this.squealTone.frequency.value = 2100;
        this.squealTone.Q.value = 9;
        this.squeal = c.createGain();
        this.squeal.gain.value = 0;
        screech.connect(this.squealTone).connect(this.squeal).connect(this.out);
        const gust = c.createBufferSource();
        gust.buffer = noiseOf(c);
        gust.loop = true;
        gust.loopStart = 1.3;
        this.windTone = c.createBiquadFilter();
        this.windTone.type = 'bandpass';
        this.windTone.frequency.value = 700;
        this.windTone.Q.value = 2.5;
        this.wind = c.createGain();
        this.wind.gain.value = 0;
        gust.connect(this.windTone).connect(this.wind).connect(this.out);
        this.sources = [this.saw, this.fifth, wobble, road, screech, gust];
        for (const source of this.sources) source.start();
    }

    /** `k`: its speed (0 idling, 1 flat out); `boost` on nitro (a little higher); `skid` 0 to 1; `tunnel`: in a wind tunnel. */
    public update(k: number, boost: boolean, skid: number, tunnel: boolean): void {
        const t = this.c.currentTime;
        const speed = Math.max(0, Math.min(1, k));
        const pitch = lerp(ENGINE.pitch, speed) * (boost ? ENGINE.boost : 1);
        this.saw.frequency.setTargetAtTime(pitch, t, ENGINE.glide);
        this.fifth.frequency.setTargetAtTime(pitch * 1.5, t, ENGINE.glide);
        this.filter.frequency.setTargetAtTime(lerp(ENGINE.cutoff, speed), t, ENGINE.glide);
        this.level.gain.setTargetAtTime(lerp(ENGINE.volume, speed), t, ENGINE.glide);
        this.tyres.gain.setTargetAtTime(lerp(ENGINE.tyres, speed), t, ENGINE.glide);
        this.squeal.gain.setTargetAtTime(SYNTH.skid ? Math.min(1, skid) * 0.06 : 0, t, 0.06);
        this.squealTone.frequency.setTargetAtTime(1900 + Math.sin(t * 23) * 160, t, 0.03);
        // (The wind: in fast, out slower; its band howling up and down.)
        const windy = tunnel && SYNTH.tunnel;
        this.wind.gain.setTargetAtTime(windy ? SYNTH.tunnelVolume : 0, t, windy ? 0.15 : 0.4);
        this.windTone.frequency.setTargetAtTime(900 + Math.sin(t * 1.7) * 350 + Math.sin(t * 4.3) * 150 + speed * 500, t, 0.08);
    }

    public stop(): void {
        const t = this.c.currentTime;
        this.out.gain.cancelScheduledValues(t);
        this.out.gain.setTargetAtTime(0, t, 0.08);
        for (const source of this.sources) source.stop(t + 0.5);
        window.setTimeout(() => this.out.disconnect(), 700);
    }
}

let engine: Engine | null = null;
let engineAsked = 0;

// (No ask for a while (the race hidden, paused): the engine fades out.)
window.setInterval(() => {
    if (engine && performance.now() - engineAsked > 250) {
        engine.stop();
        engine = null;
    }
}, 200);

// ---------------------------------------------------------------- the music

interface Chord {
    bass: number;
    pad: number[];
}

interface Style {
    bpm: number;
    /** The chords, a bar each, the bars in all (the chords repeated), the intro's bars (not looped back to). */
    chords: Chord[];
    bars: number;
    intro: number;
    /** Each part from which bar (-1: never). */
    kick: number;
    snare: number;
    hats: number;
    bass: number;
    arp: number;
    lead: number;
    /** The lead's line: a bar each (repeated), its notes on the beats (0: held, -1: rest). */
    melody: number[][];
    /** The kick on every beat (or the first and third); the bass in sixteenths (or eighths). */
    fourFloor: boolean;
    rolling: boolean;
    /** Soft: no drums but a hush of air (filtered noise swelling each bar), the lead a sine bell; else the race's. */
    soft?: boolean;
}

const STYLES: Record<Track, Style> = {
    race: {
        bpm: 112,
        chords: [
            { bass: 33, pad: [69, 72, 76] },
            { bass: 29, pad: [65, 69, 72] },
            { bass: 36, pad: [67, 72, 76] },
            { bass: 31, pad: [67, 71, 74] },
        ],
        bars: 20,
        intro: 4,
        kick: 4,
        snare: 4,
        hats: 2,
        bass: 4,
        arp: 0,
        lead: 12,
        melody: [
            [76, 0, 79, 76],
            [77, 0, 76, 72],
            [76, 0, 72, 67],
            [74, 0, 71, 74],
        ],
        fourFloor: true,
        rolling: true,
    },
    garage: {
        bpm: 78,
        chords: [
            { bass: 29, pad: [65, 69, 72, 76] },
            { bass: 28, pad: [64, 67, 71, 74] },
            { bass: 26, pad: [62, 65, 69, 72] },
            { bass: 24, pad: [60, 64, 67, 71] },
        ],
        bars: 16,
        intro: 2,
        kick: -1,
        snare: -1,
        hats: -1,
        bass: 2,
        arp: 0,
        lead: 4,
        melody: [
            [81, 0, 0, 79],
            [79, 0, 76, 0],
            [77, 0, 0, 76],
            [74, 0, 72, -1],
        ],
        fourFloor: false,
        rolling: false,
        soft: true,
    },
};

/** A track's loop: from the end of its intro to its end (s). */
export function musicLoop(track: Track): { loopStart: number; loopEnd: number } {
    const style = STYLES[track];
    const bar = (60 / style.bpm) * 4;
    return { loopStart: style.intro * bar, loopEnd: style.bars * bar };
}

/** The music's files (in the audio folder: `music-<track>.mp3`); off: made here (renderMusic), as before. */
export const MUSIC_FILES = { on: true, file: (track: Track) => `music-${track}.mp3` };
let folder = '';

const rendered = new Map<Track, Promise<{ buffer: AudioBuffer; loopStart: number }>>();

/** A track, its file loaded and decoded (once); one that won't load: made here. */
function renderTrack(track: Track): Promise<{ buffer: AudioBuffer; loopStart: number }> {
    let made = rendered.get(track);
    if (made) return made;
    made = (async () => {
        if (MUSIC_FILES.on) {
            try {
                const response = await fetch(`${folder}${MUSIC_FILES.file(track)}`);
                if (!response.ok) throw new Error(String(response.status));
                // (Decoded off line: no sound needs to be let out yet; the buffer plays in any context.)
                const buffer = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await response.arrayBuffer());
                return { buffer, loopStart: musicLoop(track).loopStart };
            } catch (error) {
                console.warn(`Music file for ${track} not loaded, made here instead:`, error);
            }
        }
        return renderMusic(track);
    })();
    rendered.set(track, made);
    return made;
}

/** A track made (off line, a few seconds' work): the tool writes these to the mp3s. */
export function renderMusic(track: Track): Promise<{ buffer: AudioBuffer; loopStart: number }> {
    return (async () => {
        const style = STYLES[track];
        const rate = 44100;
        const beat = 60 / style.bpm;
        const bar = beat * 4;
        const length = style.bars * bar;
        const c = new OfflineAudioContext(2, Math.ceil(length * rate), rate);
        const squash = c.createDynamicsCompressor();
        squash.threshold.value = -16;
        squash.ratio.value = 4;
        squash.connect(c.destination);
        const mix = c.createGain();
        mix.gain.value = 0.9;
        mix.connect(squash);
        const wet = echo(c, mix, beat * 0.75, 0.38, 0.45);
        // (A slow wide chorus on the pads: two detuned voices panned apart.)
        const left = c.createStereoPanner();
        left.pan.value = -0.6;
        left.connect(mix);
        const right = c.createStereoPanner();
        right.pan.value = 0.6;
        right.connect(mix);
        for (let b = 0; b < style.bars; b++) {
            const at = b * bar;
            const chord = style.chords[b % style.chords.length];
            // Pads: the chord held the bar, detuned saws, soft.
            for (const m of chord.pad) {
                tone(c, left, { at, dur: bar + 0.25, vol: 0.022, from: note(m), type: 'sawtooth', detune: -11, cutoff: track === 'race' ? 1500 : 1100, attack: 0.25, hold: bar - 0.1 });
                tone(c, right, { at, dur: bar + 0.25, vol: 0.022, from: note(m), type: 'sawtooth', detune: 11, cutoff: track === 'race' ? 1500 : 1100, attack: 0.25, hold: bar - 0.1 });
            }
            // (Soft: a hush of air swelling over the bar, either side.)
            if (style.soft) {
                hiss(c, left, { at, dur: bar * 1.05, vol: 0.018, from: 1400, to: 700, attack: bar * 0.45 });
                hiss(c, right, { at: at + bar * 0.5, dur: bar * 1.05, vol: 0.014, from: 900, to: 1800, filter: 'bandpass', q: 0.5, attack: bar * 0.45 });
            }
            for (let step = 0; step < 16; step++) {
                const t = at + step * (beat / 4);
                const onBeat = step % 4 === 0;
                // Drums.
                if (b >= style.kick && style.kick >= 0 && onBeat && (style.fourFloor || step % 8 === 0)) tone(c, mix, { at: t, dur: 0.32, vol: 0.85, from: 150, to: 42, glide: 0.12, type: 'sine' });
                if (b >= style.snare && style.snare >= 0 && (step === 4 || step === 12)) {
                    hiss(c, mix, { at: t, dur: 0.2, vol: 0.28, from: 1900, filter: 'bandpass', q: 0.7 });
                    hiss(c, wet, { at: t, dur: 0.12, vol: 0.12, from: 5000, filter: 'highpass' });
                    tone(c, mix, { at: t, dur: 0.1, vol: 0.2, from: 200, to: 150, type: 'triangle' });
                }
                if (b >= style.hats && style.hats >= 0 && step % 2 === 0) {
                    const open = step % 4 === 2;
                    hiss(c, open ? right : left, { at: t, dur: open ? 0.14 : 0.04, vol: open ? 0.07 : 0.06, from: 8000, filter: 'highpass' });
                }
                // The bass: rolling sixteenths (root, root, octave, root), or eighths, plucked.
                if (b >= style.bass && style.bass >= 0 && (style.rolling || step % 2 === 0)) {
                    const m = chord.bass + 12 + (step % 4 === 2 ? 12 : 0);
                    if (style.soft) {
                        // (Soft: a round low note on the beat, no growl.)
                        if (step % 4 === 0) tone(c, mix, { at: t, dur: beat * 0.95, vol: 0.12, from: note(chord.bass + 12), type: 'sine', attack: 0.03 });
                    } else tone(c, mix, { at: t, dur: style.rolling ? 0.13 : 0.24, vol: 0.2, from: note(m), type: 'sawtooth', cutoff: 700, cutoffTo: 180, q: 5 });
                }
                // The arpeggio: the chord up and down an octave, in sixteenths, through the echo.
                if (b >= style.arp && style.arp >= 0) {
                    const notes = [...chord.pad, chord.pad[0] + 12];
                    const order = [0, 1, 2, 3, 2, 1, 2, 3];
                    const m = notes[order[step % order.length] % notes.length] + (track === 'garage' ? 0 : 12);
                    if (!style.soft) tone(c, wet, { at: t, dur: 0.12, vol: 0.032, from: note(m), type: 'square', cutoff: 2400 });
                    // (Soft: gentle plucks in eighths, a sine with a breath of triangle, ringing on in the echo.)
                    else if (step % 2 === 0) {
                        tone(c, wet, { at: t, dur: 0.5, vol: 0.03, from: note(m), type: 'sine', attack: 0.008 });
                        tone(c, wet, { at: t, dur: 0.2, vol: 0.008, from: note(m + 12), type: 'triangle', attack: 0.008 });
                    }
                }
            }
            // The lead: the line, a bar each, on the beats (held notes run on), vibrato, through the echo.
            if (b >= style.lead && style.lead >= 0) {
                const line = style.melody[(b - style.lead) % style.melody.length];
                for (let k = 0; k < 4; k++) {
                    const m = line[k];
                    if (m <= 0) continue;
                    let held = 1;
                    while (k + held < 4 && line[k + held] === 0) held++;
                    if (style.soft) tone(c, wet, { at: at + k * beat, dur: held * beat * 1.4, vol: 0.045, from: note(m + 12), type: 'sine', attack: 0.01, vibrato: [4, 8] });
                    else tone(c, wet, { at: at + k * beat, dur: held * beat * 0.95, vol: 0.06, from: note(m), type: 'sawtooth', cutoff: 2600, attack: 0.03, hold: held * beat * 0.7, vibrato: [5.5, 14] });
                }
            }
        }
        const buffer = await c.startRendering();
        return { buffer, loopStart: style.intro * bar };
    })();
}

/** The tracks' crossfade: the old one out, the new one in (time constants, s: about a third of the fade). */
const MUSIC_FADE = { out: 0.7, in: 0.9 };

let track: Track = 'race';
let musicWanted = false;
let playing: { track: Track; source: AudioBufferSourceNode; gain: GainNode } | null = null;

async function playTrack(): Promise<void> {
    if (!audio() || !musicWanted || !SYNTH.music) return;
    if (playing?.track === track) return;
    const want = track;
    const { buffer, loopStart } = await renderTrack(want);
    // (The context asked for again after the wait: Howler may have made a new one meanwhile, and the bus is that one's.)
    const c = audio();
    if (!c || track !== want || playing?.track === want) return;
    // (The one before fades out as this comes in.)
    if (playing) {
        const old = playing;
        old.gain.gain.setTargetAtTime(0, c.currentTime, MUSIC_FADE.out);
        old.source.stop(c.currentTime + MUSIC_FADE.out * 6);
    }
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = loopStart;
    source.loopEnd = Math.min(buffer.duration, musicLoop(want).loopEnd);
    const gain = c.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, c.currentTime, MUSIC_FADE.in);
    source.connect(gain).connect(musicBus);
    source.start();
    playing = { track: want, source, gain };
}

// ---------------------------------------------------------------- the face

export const SynthAudio = {
    /** Where the music's files are (the audio folder: CleanAudio's). */
    setFolder(path: string): void {
        folder = path;
    },

    /** One effect (CleanAudio's names and the race's own); `loud`: times its loudness, `pitch`: times its pitch. */
    play(name: SynthName, loud = 1, pitch = 1): void {
        if (!SYNTH.on || sfxMuted) return;
        const c = audio();
        if (!c || c.state !== 'running') return;
        effect(c, name, loud, pitch);
    },

    /** The player's engine this frame (asked every frame while it runs; else it fades): its speed (0 to 1), nitro, skid (0 to 1). */
    engine(speed: number, boost: boolean, skid: number, tunnel = false): void {
        if (!SYNTH.on || !SYNTH.engine || sfxMuted) {
            engine?.stop();
            engine = null;
            return;
        }
        const c = audio();
        if (!c || c.state !== 'running') return;
        engineAsked = performance.now();
        engine ??= new Engine(c, engineBus);
        engine.update(speed, boost, skid, tunnel);
    },

    /** The low-gas alarm: rings now and then while it's asked for. */
    lowFuel(low: boolean): void {
        if (!low || !SYNTH.alarm) return;
        const now = performance.now() / 1000;
        if (now - alarmAt < 1.8) return;
        alarmAt = now;
        this.play('lowFuel');
    },

    /** Which track plays (the race's, the garage's): crossfaded to, once the music's started. */
    setTrack(next: Track): void {
        track = next;
        void playTrack();
    },

    /** The tracks loaded (the first screen up, before any touch, so the music's there when the player first taps): the one first heard first. */
    prepare(first: Track): void {
        if (!SYNTH.on || !SYNTH.music) return;
        void renderTrack(first).then(() => renderTrack(first === 'race' ? 'garage' : 'race'));
    },

    /**
     * The sound let out (a touch, a key): the context resumed now, not left for Howler (it unlocks only once its own
     * sounds are made, so the first race's engine waited till the next).
     */
    unlock(): void {
        const c = audio();
        if (c && c.state !== 'running') void c.resume().catch(() => undefined);
    },

    /** The music begins (the player's touched). */
    startMusic(): void {
        musicWanted = true;
        void playTrack();
    },

    /** The music's switch (CleanAudio's), the effects'. */
    setMusicMuted(muted: boolean): void {
        musicMuted = muted;
        if (audio()) musicBus.gain.setTargetAtTime(muted ? 0 : SYNTH.musicVolume, ctx!.currentTime, 0.1);
    },
    setSfxMuted(muted: boolean): void {
        sfxMuted = muted;
    },

    /** The volumes and switches changed (the debug panel). */
    applySettings(): void {
        if (!audio()) return;
        const t = ctx!.currentTime;
        sfxBus.gain.setTargetAtTime(SYNTH.sfxVolume, t, 0.05);
        engineBus.gain.setTargetAtTime(SYNTH.engineVolume, t, 0.05);
        musicBus.gain.setTargetAtTime(musicMuted ? 0 : SYNTH.musicVolume, t, 0.05);
        if (!SYNTH.music && playing) {
            playing.gain.gain.setTargetAtTime(0, t, 0.3);
            playing.source.stop(t + 1.5);
            playing = null;
        } else void playTrack();
    },
};
