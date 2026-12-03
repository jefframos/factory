// RaceCars.ts
//
// The cars in the game and their variations, from the editor (`npm run editor`: its Cars and Variations tabs), saved to
// data/cars.json:
//  - `cars`: the vehicles in the game (the rivals are drawn from them);
//  - `variations`: each car's looks made from it (in the game's garage, the variation maker): its body repainted, the
//    paint gun's strokes, stickers, stripes;
//  - `noOwn`: the cars whose own look (as the model comes) isn't one of them (its colours don't fit).
// A rival races in one of its car's looks, picked at random.

import data from '../../data/cars.json';
import type { CarStyle } from '../car/DirtyCar';

/** A look made from a car: its id (in the car's list), its name, the look; a test one (the editor's: never in a race). */
export interface Variation {
    id: string;
    name: string;
    style: CarStyle;
    test?: boolean;
}

interface CarsFile {
    cars: string[];
    grades?: Record<string, number>;
    starter?: string | null;
    variations?: Record<string, Variation[]>;
    noOwn?: string[];
}

const FILE = data as CarsFile;

/** The vehicles in the game (their models' names in models/cars), in the editor's order; never empty. */
export const RACE_CARS: string[] = Array.isArray(FILE.cars) && FILE.cars.length ? FILE.cars : ['car-17'];

/**
 * Only the nice cars in play (the player's picks, the rivals): graded at least `grade` in the editor (a debug switch:
 * next race). The editor's list (RACE_CARS) is all of them; the variety comes from each one's looks (MADE_LOOKS).
 */
export const NICE = { on: true, grade: 4 };

/**
 * The cars in play: the editor's starter, and the nice ones (15 in all with the editor's grades: the starter and the
 * 14 graded 4 or 5); all of the game's while NICE is off, or none are graded so; never empty.
 */
export function playCars(): string[] {
    if (!NICE.on) return RACE_CARS;
    const starter = FILE.starter && RACE_CARS.includes(FILE.starter) ? [FILE.starter] : [];
    const nice = RACE_CARS.filter((car) => car !== FILE.starter && (FILE.grades?.[car] ?? 0) >= NICE.grade);
    return nice.length ? [...starter, ...nice] : RACE_CARS;
}

/** A new player's car: the editor's starter (if it's in the game), else the least cool car in play. */
export const STARTER_CAR: string = FILE.starter && RACE_CARS.includes(FILE.starter)
    ? FILE.starter
    : [...playCars()].sort((a, b) => (FILE.grades?.[a] ?? 0) - (FILE.grades?.[b] ?? 0))[0];

/**
 * The cars' colours, one standard palette for everything (a new player's car, new cars offered, the changes, the
 * rivals), coming in as the player goes on: from race `from` each, a set more. The first: white, yellow, blue, red
 * (a new player's car is one of these); then black, silver, orange, green; later the neon ones. The stripes' likewise.
 */
export const PALETTE = {
    body: [
        [0xf4f4f6, 0xffd21f, 0x2f6bff, 0xe8302c],
        [0x1c1c24, 0xb9bec9, 0xff8a1e, 0x22c55e],
        [0xff2ec7, 0x00d8ff, 0x8a3dff, 0x7dff3a],
    ],
    stripe: [
        [0xffffff, 0x111111, 0xe8302c, 0xffd21f, 0x2f6bff],
        [0xb9bec9, 0xff8a1e],
        [0xff2ec7, 0x00d8ff],
    ],
    from: [0, 8, 16],
    /** The rivals' colours: these sets (standard car colours: the first two). */
    rivalSets: 2,
};

/** The colours there are now (`races` run): every set come in by then. */
export function paletteNow(kind: 'body' | 'stripe', races: number): number[] {
    return PALETTE[kind].filter((_, k) => races >= (PALETTE.from[k] ?? 0)).flat();
}

/** The colours of the first `sets` sets. */
function paletteSets(kind: 'body' | 'stripe', sets: number): number[] {
    return PALETTE[kind].slice(0, Math.max(1, sets)).flat();
}

/**
 * Looks made for every car (on top of the editor's variations: the rivals race in them): how many, with stripes
 * (racing over the top, a side stripe) on some (share); their colours the palette's (PALETTE.rivalSets).
 */
export const MADE_LOOKS = { on: true, count: 4, stripes: 0.6, side: 0.4 };

/** A colour from the list, not one of `not` (random: 0 to 1). */
function colourFrom(list: number[], not: (number | null)[], random: number): number {
    const left = list.filter((c) => !not.includes(c));
    const from = left.length ? left : list;
    return from[Math.floor(random * from.length) % from.length];
}

/**
 * A look made from these rolls (0 to 1): a body colour, and stripes on some; from the palette (`races` run: the
 * colours come in by then; none given: the rivals' sets).
 */
export function madeLook(roll: () => number, stripes = true, races?: number): CarStyle {
    const bodies = races === undefined ? paletteSets('body', PALETTE.rivalSets) : paletteNow('body', races);
    const lines = races === undefined ? paletteSets('stripe', PALETTE.rivalSets) : paletteNow('stripe', races);
    const body = colourFrom(bodies, [], roll());
    const racing = stripes && roll() < MADE_LOOKS.stripes ? colourFrom(lines, [body], roll()) : null;
    const side = stripes && roll() < MADE_LOOKS.side ? colourFrom(lines, [body, racing], roll()) : null;
    return { body, paint: '', decals: [], racing, side };
}

/** A new player's car's look: one of the first colours (white, yellow, blue, red), no stripes. */
export function firstLook(): CarStyle {
    const first = PALETTE.body[0];
    return { body: first[Math.floor(Math.random() * first.length)], paint: '', decals: [], racing: null, side: null };
}

/** A car's made looks (the same every time: seeded by its name). */
function madeLooksOf(car: string): { id: string; style: CarStyle }[] {
    if (!MADE_LOOKS.on) return [];
    let seed = 7;
    for (const ch of car) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483647;
    const roll = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };
    const looks: { id: string; style: CarStyle }[] = [];
    const bodies = new Set<number>();
    for (let k = 0; looks.length < MADE_LOOKS.count && k < MADE_LOOKS.count * 4; k++) {
        const style = madeLook(roll);
        if (bodies.has(style.body!)) continue;
        bodies.add(style.body!);
        looks.push({ id: `made${looks.length}`, style });
    }
    return looks;
}

/**
 * The rivals by how cool their cars are (the editor's grades, 1 to 5; ungraded: `ungraded`): about the player's car's
 * own (so the race is even, whatever car it is), a little under it at first (`start`) and rising with the races to a
 * little over it (`most`, reached at `racesToTop`); how strongly they keep to that (higher: closer; 0: any car alike:
 * some variety either way).
 */
export const RIVAL_GRADES = { ungraded: 3, start: -0.6, most: 0.8, racesToTop: 24, keep: 1.2 };

/** The grade a race's rivals are about: the player's car's, a little under or over as they've gone on. */
export function rivalAim(player: string, race: number): number {
    const along = Math.min(1, race / Math.max(1, RIVAL_GRADES.racesToTop));
    return Math.max(1, Math.min(5, gradeOf(player) + RIVAL_GRADES.start + (RIVAL_GRADES.most - RIVAL_GRADES.start) * along));
}

/** How cool a car is (1 to 5). */
export function gradeOf(car: string): number {
    return FILE.grades?.[car] ?? RIVAL_GRADES.ungraded;
}

/** Every vehicle the file knows (in the game, or with variations), in order: the debug's car test goes through them. */
export const LISTED_CARS: string[] = [...new Set([...RACE_CARS, ...Object.keys(FILE.variations ?? {})])].sort();

/** A car's variations (none: only its own look). */
export function variationsOf(car: string): Variation[] {
    return FILE.variations?.[car] ?? [];
}

/** One of a car's variations by its id. */
export function variationOf(car: string, id: string): Variation | undefined {
    return variationsOf(car).find((variation) => variation.id === id);
}

/**
 * A car's looks in the game: its own (null: as the model comes; unless left out) and its variations, not the test ones
 * (`tests`: only those: the debug's car test); never none.
 */
export function looksOf(car: string, tests = false): { id: string; style: CarStyle | null }[] {
    if (tests) {
        const test = variationsOf(car).filter((variation) => variation.test).map((variation) => ({ id: variation.id, style: variation.style as CarStyle | null }));
        if (test.length) return test;
    }
    const looks: { id: string; style: CarStyle | null }[] = FILE.noOwn?.includes(car) ? [] : [{ id: 'own', style: null }];
    for (const variation of variationsOf(car)) if (!variation.test) looks.push({ id: variation.id, style: variation.style });
    looks.push(...madeLooksOf(car));
    return looks.length ? looks : [{ id: 'own', style: null }];
}

/**
 * `count` rivals for race `race` (from 0), none the player's car: each a different car while there are enough (with too
 * few picked, cars come again); cars about as cool as the player's more likely (RIVAL_GRADES).
 */
export function pickRivals(count: number, player: string, random: () => number, race = 0): string[] {
    const pool = playCars().filter((name) => name !== player);
    const from = pool.length ? pool : playCars();
    const aim = rivalAim(player, race);
    const weight = (car: string) => Math.exp(-Math.abs(gradeOf(car) - aim) * RIVAL_GRADES.keep);
    const left = [...from];
    const picks: string[] = [];
    while (picks.length < count) {
        if (!left.length) left.push(...from);
        // (A pick by weight: a car nearer the race's coolness more likely.)
        let roll = random() * left.reduce((sum, car) => sum + weight(car), 0);
        let k = 0;
        while (k < left.length - 1 && (roll -= weight(left[k])) > 0) k++;
        picks.push(left.splice(k, 1)[0]);
    }
    return picks;
}
