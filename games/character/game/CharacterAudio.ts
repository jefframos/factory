import { AudioChannels } from '../../../core/audio/AudioChannels';
import music from '../assets/audio/music.mp3?url';
import { SaveStorage } from '../../../core/platforms/SaveStorage';

/** Every sound in assets/audio (tools/build-audio.mjs: recorded, realistic; peaks normalised, the mix set here). */
const urls = import.meta.glob<string>('../assets/audio/*.ogg', { eager: true, query: '?url', import: 'default' });
const url = (name: string): string => {
    const found = urls[`../assets/audio/${name}.ogg`];
    if (!found) throw new Error(`Character sound missing: ${name} (npm --prefix games/character run audio)`);
    return found;
};

/** The mix: each sound's volume (0..1). Names with variants (`step` 0..4...) are picked from by CHARACTER_SOUNDS. */
const MIX: Record<string, number> = {
    click: 0.35, reward: 0.4,
    'step-0': 0.32, 'step-1': 0.32, 'step-2': 0.32, 'step-3': 0.32, 'step-4': 0.32,
    'step-stone-0': 0.3, 'step-stone-1': 0.3, 'step-stone-2': 0.3,
    'step-water': 0.35,
    jump: 0.3, wings: 0.45, land: 0.45, 'land-hard': 0.6, body: 0.6, bounce: 0.5,
    'coin-0': 0.5, 'coin-1': 0.5, 'coin-2': 0.45, gem: 0.45, keys: 0.45, chest: 0.5, metal: 0.4,
    splash: 0.6, 'splash-small': 0.45, sizzle: 0.55, burn: 0.5, chomp: 0.7,
    rail: 0.45, 'crash-car': 0.65, 'crash-bike': 0.55,
    'cut-0': 0.22, 'cut-1': 0.22, 'cut-2': 0.22, 'cut-3': 0.22, 'cut-4': 0.22, 'cut-5': 0.22,
    'loop-lava': 0.5, 'loop-water': 0.35, 'loop-poison': 0.4,
};

/** Overall level of the world sounds (everything in MIX but the UI's click/reward), over their MIX volumes. */
export const SFX_LEVEL = 0.55;
const UI_SOUNDS = new Set(['click', 'reward']);

/** Sounds with variants: one picked each time (never the same twice running). */
export const CHARACTER_SOUNDS = {
    step: ['step-0', 'step-1', 'step-2', 'step-3', 'step-4'],
    stepStone: ['step-stone-0', 'step-stone-1', 'step-stone-2'],
    stepWater: ['step-water'],
    coin: ['coin-0', 'coin-1', 'coin-2'],
    cut: ['cut-0', 'cut-1', 'cut-2', 'cut-3', 'cut-4', 'cut-5'],
} as const;

const last = new Map<readonly string[], number>();
/** One of `names` (not the last one picked, if there's a choice). */
export function pick(names: readonly string[]): string {
    let index = Math.floor(Math.random() * names.length);
    if (names.length > 1 && index === last.get(names)) index = (index + 1) % names.length;
    last.set(names, index);
    return names[index];
}

/** Local demo assets; importing games can supply their own core AudioChannels catalog. `musicAfter`: the music isn't
 *  fetched before it resolves (pass one that resolves after loading, so the soundtrack never slows the start). */
export function createCharacterAudio(report: (error: unknown) => void, storageKey = 'character.audio', musicAfter?: Promise<void>): AudioChannels {
    return new AudioChannels({
        storage: SaveStorage, storageKey, report,
        music: { src: music, volume: 0.18 }, musicAfter,
        sounds: Object.fromEntries(Object.entries(MIX).map(([name, volume]) =>
            [name, { src: url(name), volume: UI_SOUNDS.has(name) ? volume : volume * SFX_LEVEL }])),
    });
}
