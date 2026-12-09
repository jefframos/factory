// resolve.ts: what a catch turns into. A game type only reports where it landed (the biome) and how well it was done
// (0..1); this picks the species, look and size, with separate seeded dice for each, the same seed giving the same
// creature. Gear and a good action make rarer results likelier, bounded (BALANCE.quality.cap); never past the biome.

import { APPEARANCES, RARITIES, SIZES, type Appearance, type Balance, type Rarity, type Size, type Species } from '../config/balance';

/** A small, fast, seeded generator (mulberry32): floats in [0, 1). */
export function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Mixes numbers into one seed (a save's seed, the catch number, which die). */
export function mix(...parts: number[]): number {
    let h = 2166136261;
    for (const part of parts) {
        h = Math.imul(h ^ (part >>> 0), 16777619);
        h ^= h >>> 13;
    }
    return h >>> 0;
}

function pick<T>(entries: readonly (readonly [T, number])[], roll: number): T {
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    let at = roll * total;
    for (const [value, weight] of entries) {
        if (at < weight) return value;
        at -= weight;
    }
    return entries[entries.length - 1][0];
}

/** How much a catch leans towards rare: gear tier and action quality, capped. */
export function boostFor(balance: Balance, gearTier: number, quality: number): number {
    const q = Number.isFinite(quality) ? Math.min(1, Math.max(0, quality)) : 0;
    return Math.min(balance.quality.cap, balance.quality.perTier * Math.max(0, gearTier - 1) + balance.quality.perfect * q);
}

/** Rank r (0 = the plainest) gets weight × (1 + boost)^r: boost 0 is the base table. */
function leaned<T extends string>(order: readonly T[], weights: Record<T, number>, boost: number): [T, number][] {
    return order.map((key, rank) => [key, weights[key] * Math.pow(1 + boost, rank)]);
}

export interface Resolved { species: string; appearance: Appearance; size: Size; /** Its colour (Balance.colorVariants; absent: 0, the species' own). */ variant?: number }

/** The species in a biome, weighted by rarity; rarities with no species there drop out (the rest share). */
export function speciesOdds(balance: Balance, biome: string, boost: number): [Species, number][] {
    const here = balance.species.filter(s => s.biome === biome);
    if (!here.length) throw new Error(`No species in biome ${biome}`);
    const rarityWeight = new Map<Rarity, number>(leaned(RARITIES, balance.rarityWeights, boost));
    const perRarity = new Map<Rarity, number>();
    for (const s of here) perRarity.set(s.rarity, (perRarity.get(s.rarity) ?? 0) + 1);
    return here.map(s => [s, rarityWeight.get(s.rarity)! / perRarity.get(s.rarity)!]);
}

export function resolveCatch(balance: Balance, biome: string, boost: number, seed: number): Resolved {
    const species = pick(speciesOdds(balance, biome, boost), seeded(mix(seed, 1))());
    const appearance = pick(leaned(APPEARANCES, balance.appearanceWeights, boost), seeded(mix(seed, 2))());
    const size = pick(leaned(SIZES, balance.sizeWeights, boost), seeded(mix(seed, 3))());
    // (Its own die: the species, look and size rolls are as they were without colours.)
    const v = balance.colorVariants;
    if (!v) return { species: species.id, appearance, size };
    const count = Math.min(v.weights.length, v.count?.[species.id] ?? v.weights.length);
    const variant = pick(v.weights.slice(0, count).map((w, i) => [i, w * Math.pow(1 + boost, i)] as const), seeded(mix(seed, 4))());
    return { species: species.id, appearance, size, variant };
}
