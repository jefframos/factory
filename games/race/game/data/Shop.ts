// Shop.ts
//
// What the garage's customizing has: the colours (the paint bucket's, the paint gun's, the stickers') and the stickers
// (the shapes laid on the paint, the stripes). A few are there from the start; more come with the races run (the
// progression: a race's number reached); the rest are bought with coins (kept: RaceProgress.owns). Master stickers come
// late in the races.

import { RaceProgress } from './RaceProgress';
import { gradeOf } from './RaceCars';

/** How one's got: there from the start, at a race's number (reached), or for coins. */
export type Unlock = { free: true } | { race: number } | { coins: number };

export interface ShopColor {
    id: string;
    color: number;
    unlock: Unlock;
}

export interface ShopSticker {
    id: string;
    /** A shape (the car's decal kind: DECALS' order), or a stripe; in its colour (sold so: no colour picked). */
    shape?: number;
    stripe?: 'racing' | 'side';
    color: number;
    unlock: Unlock;
}
const c = (color: number, unlock: Unlock): ShopColor => ({ id: `color-${color.toString(16).padStart(6, '0')}`, color, unlock });

/** The colours: the plain ones first (free), the race's (as they come), the neon ones (bought). */
export const SHOP_COLORS: ShopColor[] = [
    c(0xe8302c, { free: true }), c(0x2a6ee0, { free: true }), c(0xffc21f, { free: true }),
    c(0x2fb24a, { free: true }), c(0xf2f2f2, { free: true }), c(0x1b1e24, { free: true }),
    c(0xff7a1f, { race: 2 }), c(0x8a3ad8, { race: 4 }), c(0x27c4d8, { race: 6 }),
    c(0xff5fa8, { race: 9 }), c(0x9aa4b4, { race: 12 }), c(0x7a1f2a, { race: 15 }),
    c(0xff2e88, { coins: 150 }), c(0x2fd6ff, { coins: 150 }), c(0xb04dff, { coins: 200 }), c(0x6a3dff, { coins: 200 }),
    c(0x27e0b4, { coins: 250 }), c(0x3a4a6b, { coins: 250 }), c(0xffe14a, { coins: 300 }), c(0xff4a3a, { coins: 300 }),
];

/** The stickers' colours (each sticker sold in each): white, pink, cyan, gold, red, black. */
export const STICKER_COLORS = [0xffffff, 0xff2ec7, 0x00e5ff, 0xffd23c, 0xff4a3a, 0x1b1e24];
/**
 * Each sticker (a shape or a stripe): how it's got in its first colour, and how much dearer each other colour is (coins;
 * the first two colours of a free one free too). The checker's a master's: late in the races, every colour.
 */
const STICKER_KINDS: { key: string; shape?: number; stripe?: 'racing' | 'side'; unlock: Unlock; dearer: number }[] = [
    { key: 'star', shape: 0, unlock: { free: true }, dearer: 60 },
    { key: 'ring', shape: 1, unlock: { free: true }, dearer: 60 },
    { key: 'racing', stripe: 'racing', unlock: { free: true }, dearer: 80 },
    { key: 'heart', shape: 2, unlock: { coins: 120 }, dearer: 40 },
    { key: 'diamond', shape: 3, unlock: { coins: 180 }, dearer: 40 },
    { key: 'side', stripe: 'side', unlock: { coins: 150 }, dearer: 40 },
    { key: 'checker', shape: 4, unlock: { race: 8 }, dearer: 0 },
];

/** Every sticker in every colour, a sticker's colours together. */
export const SHOP_STICKERS: ShopSticker[] = STICKER_KINDS.flatMap((kind) => STICKER_COLORS.map((color, n): ShopSticker => {
    const base = kind.unlock;
    const unlock: Unlock = 'race' in base ? base : 'free' in base ? (n < 2 ? base : { coins: kind.dearer * n }) : { coins: base.coins + kind.dearer * n };
    return { id: `sticker-${kind.key}-${color.toString(16).padStart(6, '0')}`, shape: kind.shape, stripe: kind.stripe, color, unlock };
}));

/** Whether it's the player's now: from the start, its race reached, or bought. */
export function isOpen(item: { id: string; unlock: Unlock }): boolean {
    const unlock = item.unlock;
    if ('free' in unlock) return true;
    if ('race' in unlock) return RaceProgress.races + 1 >= unlock.race;
    return RaceProgress.owns(item.id);
}

/** Bought (its coins paid, kept); false: not enough coins, or not one that's bought. */
export function buy(item: { id: string; unlock: Unlock }): boolean {
    if (!('coins' in item.unlock) || isOpen(item)) return false;
    return RaceProgress.buy(item.id, item.unlock.coins);
}

/**
 * The cars' prices (coins), by how cool each is (the editor's grade, 1 to 5: the cooler, the dearer). The starter car is
 * the player's from the start.
 */
export const CAR_PRICES = [0, 300, 800, 1600, 3000, 5000];

/** A variation (a model in another colour, its details) dearer than its model by this much (times). */
export const VARIATION_PRICE = 1.25;

/** A car's price (its id: a model, or a model's variation). */
export function carPrice(id: string): number {
    const [model, variation] = id.split('~');
    const base = CAR_PRICES[Math.max(1, Math.min(5, Math.round(gradeOf(model))))];
    return variation ? Math.round((base * VARIATION_PRICE) / 50) * 50 : base;
}
