// CleanAudio.ts
//
// The garage's sounds (raw-assets/audio, from library3d/sounds; `npm run audio`): one-shots with a pitch and a loudness of
// their own each time (a hundred bubbles don't sound like a machine), two loops that follow what's being done (the
// rubbing, soft and wet, as loud as the rub is quick; the power washer's hiss while it sprays), and the music: a lo-fi loop
// under it all, faded in once the player's touched (no browser plays any before that).

import { Howl, Howler } from 'howler';
import { SaveStorage } from 'core/platforms/SaveStorage';
import PlatformHandler from 'core/platforms/PlatformHandler';
import SoundManager from 'core/audio/SoundManager';
import { SYNTH, SynthAudio } from './SynthAudio';

/** The music and the sound effects, each 'on' or 'off' (kept). */
const MUSIC_KEY = 'race.music';
const SFX_KEY = 'race.sfx';

interface Sound {
    files: string[];
    volume: number;
    /** The pitch, and how much it varies either way. */
    rate?: number;
    spread?: number;
}

const takes = (name: string, count: number) => Array.from({ length: count }, (_, i) => `${name}-${i + 1}`);

const SOUNDS = {
    bubble: { files: takes('bubble', 3), volume: 0.35, spread: 0.18 },
    splat: { files: takes('splat', 1), volume: 0.35, spread: 0.15 },
    glass: { files: takes('glass', 1), volume: 0.18, rate: 1.4, spread: 0.2 },
    sparkle: { files: takes('sparkle', 1), volume: 0.4, spread: 0.06 },
    coins: { files: takes('coins', 2), volume: 0.4, spread: 0.08 },
    cash: { files: ['cash'], volume: 0.55 },
    win: { files: ['win'], volume: 0.6 },
    complete: { files: ['complete'], volume: 0.5 },
    error: { files: ['error'], volume: 0.25 },
    tap: { files: ['tap'], volume: 0.4, spread: 0.05 },
    pop: { files: takes('pop', 2), volume: 0.4, spread: 0.12 },
    whoosh: { files: ['whoosh'], volume: 0.25, spread: 0.1 },
    drops: { files: ['drops'], volume: 0.4, spread: 0.1 },
    doorRoll: { files: ['door-roll'], volume: 0.45, spread: 0.05 },
    doorShut: { files: ['door-shut'], volume: 0.45, spread: 0.05 },
    engine: { files: ['engine'], volume: 0.35, spread: 0.06 },
} satisfies Record<string, Sound>;

export type SoundName = keyof typeof SOUNDS;

/** The loops: their files, their loudest, how quickly they follow (a second's share). */
const LOOPS = {
    rub: { file: 'scrub-loop', volume: 0.42, follow: 10 },
    spray: { file: 'spray-loop', volume: 0.5, follow: 14 },
};
export type LoopName = keyof typeof LOOPS;

/** The music: how loud, how long it takes to come in (ms). */
const MUSIC = { file: 'music', volume: 0.16, comesIn: 3500 };

const loaded = new Map<string, Howl>();
const loops = new Map<LoopName, { howl: Howl; id: number; level: number; target: number; rate: number; targetRate: number }>();
let clock = 0;
/** Heard first; how many are got at once. */
const FIRST: SoundName[] = ['tap', 'bubble', 'pop', 'sparkle', 'coins', 'drops'];
const AT_ONCE = 3;

let music: Howl | undefined;
let musicWanted = false;
let soundsIn = false;
let path = '';
let musicOff = false;
let sfxOff = false;
let paused = false;
/** Hushed for an ad (Gameplay.commercialBreak). */
let hushed = false;

/** Howler's mute: the platform's mute (always wins) or the game being hidden. The music's own switch mutes the music. */
function applyMute(): void {
    Howler.mute(paused || hushed || SoundManager.instance.platformMuted);
    music?.mute(musicOff);
    SynthAudio.setMusicMuted(musicOff);
}

export const CleanAudio = {
    saveKeys: [MUSIC_KEY, SFX_KEY],

    initialize(folder: string): void {
        path = `./${folder}/audio/`;
        SynthAudio.setFolder(path);
        musicOff = SaveStorage.getItem(MUSIC_KEY) === 'off';
        sfxOff = SaveStorage.getItem(SFX_KEY) === 'off';
        SynthAudio.setSfxMuted(sfxOff);
        applyMute();
        PlatformHandler.instance.onPause.add(() => {
            paused = true;
            applyMute();
        });
        PlatformHandler.instance.onResume.add(() => {
            paused = false;
            applyMute();
        });
        SoundManager.instance.onMuteChange.add(applyMute);
    },

    /** The sounds, once the first screen's up: a few at a time, the soonest heard first; the loops; then the music, if wanted. */
    loadInBackground(): void {
        const order = [...new Set([...FIRST, ...(Object.keys(SOUNDS) as SoundName[])])];
        const left: { file: string; volume: number; loop?: LoopName }[] = order.flatMap((name) => (SOUNDS[name] as Sound).files.map((file) => ({ file, volume: SOUNDS[name].volume })));
        for (const name of Object.keys(LOOPS) as LoopName[]) left.push({ file: LOOPS[name].file, volume: 0, loop: name });
        let busy = AT_ONCE;
        const next = (): void => {
            const one = left.shift();
            if (one) {
                const howl = new Howl({ src: [`${path}${one.file}.mp3`], volume: one.volume, loop: !!one.loop, onload: next, onloaderror: next });
                if (one.loop) loops.set(one.loop, { howl, id: -1, level: 0, target: 0, rate: 1, targetRate: 1 });
                else loaded.set(one.file, howl);
                return;
            }
            busy--;
            if (busy > 0) return;
            soundsIn = true;
            if (musicWanted) this.startMusic();
        };
        for (let i = 0; i < AT_ONCE; i++) next();
    },

    /** Plays one of its takes; `loud`: times its volume, `pitch`: times its pitch. */
    play(name: SoundName, loud = 1, pitch = 1): void {
        if (sfxOff) return;
        // (The synth's own, when it's on: SynthAudio.)
        if (SYNTH.on) {
            SynthAudio.play(name, loud, pitch);
            return;
        }
        const sound: Sound = SOUNDS[name];
        const howl = loaded.get(sound.files[Math.floor(Math.random() * sound.files.length)]);
        if (!howl || howl.state() !== 'loaded') return;
        const spread = sound.spread ?? 0;
        const id = howl.play();
        howl.rate((sound.rate ?? 1) * pitch * (1 + (Math.random() - 0.5) * 2 * spread), id);
        howl.volume(Math.min(1, sound.volume * loud * (0.88 + Math.random() * 0.12)), id);
    },

    /** A loop as loud as this (0 to 1, a little over for a swell) now, at this pitch: it glides there (each frame, `update`). */
    loop(name: LoopName, level: number, rate = 1): void {
        const loop = loops.get(name);
        if (!loop) return;
        if (level >= loop.target) loop.targetRate = rate;
        loop.target = Math.max(loop.target, Math.min(1.4, level));
    },

    /** The loops gliding to where they're wanted, then wanting nothing (asked again next frame, or they fade). */
    update(delta: number): void {
        clock += delta;
        for (const [name, loop] of loops) {
            const target = sfxOff ? 0 : loop.target;
            const glide = 1 - Math.exp(-delta * LOOPS[name].follow);
            loop.level += (target - loop.level) * glide;
            loop.rate += (loop.targetRate - loop.rate) * glide;
            loop.target = 0;
            if (loop.howl.state() !== 'loaded') continue;
            if (loop.level > 0.01 && loop.id < 0) loop.id = loop.howl.play();
            if (loop.id >= 0) {
                loop.howl.volume(Math.min(1, loop.level * LOOPS[name].volume), loop.id);
                // (A slight flutter: water through a nozzle is never quite steady.)
                loop.howl.rate(loop.rate * (1 + Math.sin(clock * 7.3) * 0.012 + Math.sin(clock * 2.1) * 0.02), loop.id);
                if (loop.level <= 0.01) {
                    loop.howl.pause(loop.id);
                    loop.id = -1;
                }
            }
        }
    },

    /** The music comes in (the player's touched: no browser plays any before that). Once. */
    startMusic(): void {
        // (The synth's tracks, when it's on: SynthAudio.)
        if (SYNTH.on && SYNTH.music) {
            SynthAudio.startMusic();
            return;
        }
        musicWanted = true;
        if (music || !soundsIn) return;
        music = new Howl({ src: [`${path}${MUSIC.file}.mp3`], volume: 0, loop: true });
        music.mute(musicOff);
        music.once('load', () => {
            const id = music!.play();
            music!.fade(0, MUSIC.volume, MUSIC.comesIn, id);
        });
    },

    get musicOn(): boolean {
        return !musicOff;
    },

    get sfxOn(): boolean {
        return !sfxOff;
    },

    /** All sound hushed (an ad on) or back. */
    hush(on: boolean): void {
        hushed = on;
        applyMute();
    },

    /** The music on or off (kept). */
    setMusic(on: boolean): void {
        musicOff = !on;
        applyMute();
        SaveStorage.setItem(MUSIC_KEY, on ? 'on' : 'off');
    },

    /** The sound effects on or off (kept). */
    setSfx(on: boolean): void {
        sfxOff = !on;
        SynthAudio.setSfxMuted(sfxOff);
        SaveStorage.setItem(SFX_KEY, on ? 'on' : 'off');
    },
};
