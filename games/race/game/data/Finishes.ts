// Finishes.ts
//
// What's under the dirt: each car comes in with a paint the player doesn't know till it's cleaned. Mostly its own colour or
// a common one; now and then a rare one (gold, chrome, pearl, candy), with a shine of its own. Each car's is fixed by its
// number (the same car, the same finish), and the collection keeps which finishes of each vehicle have been found.

/** A finish: its paint's colour (null: the model's own), whether it's rare, and a rare one's shine. */
export interface Finish {
    id: string;
    color: number | null;
    rare: boolean;
    /** How metal (its reflections take its colour), how much of a mirror (at least), how rough (times), its flakes. */
    metal?: number;
    refl?: number;
    rough?: number;
    flake?: number;
    /** A pearl's colour shift. */
    pearl?: number;
}

export const COMMON: Finish[] = [
    { id: 'own', color: null, rare: false },
    { id: 'red', color: 0xd8242a, rare: false },
    { id: 'blue', color: 0x2f6fe0, rare: false },
    { id: 'white', color: 0xf2f2f2, rare: false },
    { id: 'black', color: 0x24262c, rare: false },
    { id: 'yellow', color: 0xf5c518, rare: false },
    { id: 'green', color: 0x2fa84f, rare: false },
    { id: 'orange', color: 0xf07a1a, rare: false },
    { id: 'silver', color: 0xb8bec8, rare: false },
];

export const RARE: Finish[] = [
    { id: 'gold', color: 0xffc53a, rare: true, metal: 0.9, refl: 0.5, rough: 0.35, flake: 1 },
    { id: 'chrome', color: 0xe8eef5, rare: true, metal: 1, refl: 0.85, rough: 0.08, flake: 0 },
    { id: 'pearl', color: 0xf6f1ff, rare: true, metal: 0.2, refl: 0.4, rough: 0.5, flake: 0.5, pearl: 1 },
    { id: 'candy', color: 0xc0102a, rare: true, metal: 0.7, refl: 0.45, rough: 0.3, flake: 1 },
];

export const FINISHES: Finish[] = [...COMMON, ...RARE];

/**
 * The odds: a rare one (a share of cars); of the rest, its own colour (a share). The first rare comes for sure on this car
 * (the third: the hook, early). Debug: every car rare.
 */
export const FINISH_ODDS = { rare: 1 / 8, own: 0.4, firstRareAt: 2, allRare: false };

export function finishById(id: string): Finish | undefined {
    return FINISHES.find((finish) => finish.id === id);
}

/** Car `n`'s finish (the same every time for the same `n`). */
export function finishFor(n: number): Finish {
    const roll = (salt: number) => {
        const x = Math.sin(n * 91.7 + salt * 271.3) * 43758.5453;
        return x - Math.floor(x);
    };
    if (n === FINISH_ODDS.firstRareAt) return RARE[0];
    // (The first cars, before it: their own colours, as they were made: easy to read while learning.)
    if (n < FINISH_ODDS.firstRareAt) return COMMON[0];
    if (FINISH_ODDS.allRare || roll(1) < FINISH_ODDS.rare) return RARE[Math.floor(roll(2) * RARE.length)];
    if (roll(3) < FINISH_ODDS.own) return COMMON[0];
    return COMMON[1 + Math.floor(roll(4) * (COMMON.length - 1))];
}
