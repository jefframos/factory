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

/** A new player's car: the editor's starter (if it's in the game), else the first car. */
export const STARTER_CAR: string = FILE.starter && RACE_CARS.includes(FILE.starter) ? FILE.starter : RACE_CARS[0];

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
    return looks.length ? looks : [{ id: 'own', style: null }];
}

/**
 * `count` rivals for race `race` (from 0), none the player's car: each a different car while there are enough (with too
 * few picked, cars come again); cars about as cool as the player's more likely (RIVAL_GRADES).
 */
export function pickRivals(count: number, player: string, random: () => number, race = 0): string[] {
    const pool = RACE_CARS.filter((name) => name !== player);
    const from = pool.length ? pool : RACE_CARS;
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
