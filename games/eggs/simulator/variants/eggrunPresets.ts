// eggrunPresets.ts: Egg Run's tunings as named presets (egg-plan/egg-run-evolution: config/proposed-presets.json),
// resolved once per session in this order: the shared BALANCE → Egg Run's own overrides → the preset. Nothing here
// changes BALANCE or Launch: eggRunBalance() returns a copy. 'baseline' is the game as it was before the plan (the
// control); 'phase1' is the first-session experiment. A release plays DEFAULT_RUN_PRESET; ?dev can pick another
// (?preset=<id>, saved nowhere: the dev panel reloads with it). No 3D in here: the economy sim uses it too.

import { APPEARANCES, MORE_BIOMES, MORE_MILESTONES, MORE_SPECIES, RARITIES, type Balance, type Size } from '../config/balance';
import type { RunProgress, SaveData } from '../domain/Sanctuary';
import { mix, seeded, type Resolved } from '../domain/resolve';

export type RunPresetId = 'baseline' | 'phase1' | 'phase2' | 'phase2b' | 'phase3' | 'phase4';

export interface RunPreset {
    id: RunPresetId;
    /** Logged with every experiment metric, so results are never mixed across tunings. */
    version: string;
    /** The meadow's guardian sleeps until this many eggs are home. */
    wakeAfter: number;
    /**
     * The first real chase, once per save (undefined: none): the meadow's guardian made gentler for it (speed m/s,
     * reaction s, longest chase s), woken by the pickup itself, and the guide sends the player to the middle nest, whose
     * egg is never a heavy one then.
     */
    tutorialChase?: {
        speed: number; react: number; maxSeconds: number;
        /** Until then the guardian keeps to the far end of the meadow (its bed by the steps), well away from that nest. */
        keepAway?: boolean;
    };
    /**
     * Power from a delivery, paid only when the egg is home (undefined: the old flat BALANCE.powerPerCatch per catch):
     * a normal egg, a heavy one (giant or colossal, total), a chase escaped on the way, a new species, the first escape
     * ever (once per save).
     */
    rewards?: { normal: number; heavy: number; escaped: number; newSpecies: number; firstEscape: number };
    /** The treadmill's first tier, power a second (undefined: powerPerRep[0] per step). */
    treadmillTier1PerSecond?: number;
    /** Biome power gates by id (the others as BALANCE). */
    biomePower: Record<string, number>;
    /** The first animal placed: this many coins (milestone 'first-place'). */
    firstAnimalCoins: number;
    /** The first price of each: luck (gear tier 2), treadmill (tier 2), pen (5th spot), shoes (first pair). */
    firstPrices: { luck: number; treadmill: number; pen: number; shoes: number };
    /** A repeat hatch (a species already found, normal look and size): drop, hatch and card times (undefined: as new). */
    quickReveal?: { drop: number; hatch: number; card: number };
    /** A chase gives up after this long (s). */
    chaseSeconds: number;
    /** Carrying, by egg size: run speed × this (undefined: RUN.carry, normal or heavy). */
    carry?: Record<Size, number>;
    /** Carrying, by egg size: jump height × this, 0 none (undefined: heavy eggs none, others full). */
    jump?: Record<Size, number>;
    /** Egg labels: what an egg is, readable from this far (m) before walking into it (undefined: none). */
    eggLabelRange?: number;
    /** More nests in every biome (RUN.nests' `more` ones): 6 eggs a biome instead of 3. */
    extraNests?: boolean;
    /**
     * The super egg (undefined: none): one a biome, at its far end, beside the guardian's bed. Huge (colossal × `scale`),
     * glowing, a beam of light over it; always the biome's best (superEggFor). Shows once `after` eggs are home and the
     * gentle first chase is over; back `refill` s after it's taken home. Taking it enrages the biome's guardian, even
     * asleep: it reacts in `rage.react` s, runs at its chase speed × `rage.speed`, for `rage.seconds` s (it still stops
     * at its biome's edge). Home, it pays `power` (on top of the heavy egg's reward).
     */
    superEgg?: { after: number; refill: number; scale: number; power: number; rage: { react: number; speed: number; seconds: number };
        /** Caught with it (or into lava): this much power anyway, for trying (undefined: nothing). */
        consolation?: number };
    /** The deer's charge and the tiger's pounce (RUN.abilities; egg-plan 2C). */
    guardianAbilities?: boolean;
    /**
     * Eggs hatch on a timer: one carried into the pen is set down on a spot inside the gate and hatches after this many
     * seconds (real time), by its size; the super egg `super`; the very first egg `first` (the tutorial). The player
     * comes back to it to hatch it. Without: it hatches at once.
     */
    incubate?: { first: number; seconds: Record<'tiny' | 'normal' | 'giant' | 'colossal', number>; super: number };
    /** Four rivals who stay, each with a pen of their own filling with big animals, ranked by speed on a scoreboard
     *  against the player, the top ones in an aura (RIVALS); instead of passers-by. */
    rivals?: boolean;
    /** The first this-many eggs home hatch at once, whatever `incubate` says (the first animals seen straight away). */
    instantHatch?: number;
    /**
     * Safe while learning (undefined: never): until `eggs` eggs are home, and (`newBiome`) in a biome till its first
     * animal's found, a guardian that reaches the player gives up instead (resting `rest` s) and lava puts the player
     * back on the ground beside it; the egg stays in their arms. Never with a super egg.
     */
    safeStart?: { eggs: number; newBiome: boolean; rest: number };
    /** More biomes past the jungle (MORE_BIOMES: lagoon, desert, glacier, volcano, their animals and milestones). Rebirth still
     *  opens with the jungle. */
    moreBiomes?: boolean;
    /** Guardians' chase speed by biome (m/s; the others RUN.chase). */
    chaseSpeed?: Record<string, number>;
}

/** Phase 1 plus egg-plan 2A: labels on the eggs before pickup, and the carry and jump by egg size. */
const PHASE2: RunPreset = {
    id: 'phase2', version: 'eggrun-phase2a-1', wakeAfter: 1,
    tutorialChase: { speed: 3.4, react: 0.8, maxSeconds: 8 },
    rewards: { normal: 5, heavy: 10, escaped: 3, newSpecies: 10, firstEscape: 15 },
    treadmillTier1PerSecond: 3,
    biomePower: { forest: 100, jungle: 400 },
    firstAnimalCoins: 50,
    firstPrices: { luck: 100, treadmill: 150, pen: 100, shoes: 200 },
    quickReveal: { drop: 0.35, hatch: 0.35, card: 0.6 },
    chaseSeconds: 5.5,
    carry: { tiny: 0.98, normal: 0.92, giant: 0.78, colossal: 0.65 },
    jump: { tiny: 1, normal: 1, giant: 0.65, colossal: 0 },
    eggLabelRange: 6,
};

/**
 * phase2 plus: six eggs a biome (were three), a super egg at each biome's far end, a gentler first chase (the cow kept
 * away at the far end until the middle egg is taken, slower, slower to react), and the deer's charge and the tiger's
 * pounce (egg-plan 2C).
 */
const PHASE2B: RunPreset = {
    ...PHASE2,
    id: 'phase2b', version: 'eggrun-phase2b-2',
    tutorialChase: { speed: 3, react: 1.2, maxSeconds: 7, keepAway: true },
    extraNests: true,
    superEgg: { after: 3, refill: 90, scale: 1.6, power: 40, rage: { react: 0.25, speed: 1.1, seconds: 8 } },
    guardianAbilities: true,
    incubate: { first: 3, seconds: { tiny: 6, normal: 8, giant: 15, colossal: 25 }, super: 40 },
    rivals: true,
};

/**
 * phase2b tuned on the first playtest (2026-12-09: 589 gameplays, 4:50 average; egg-plan PROGRESS.md): a quarter of new
 * players left between their first egg and their first animal, and a third of trips ended caught. The first three eggs
 * hatch at once; the first eggs, and each new biome till its first animal, are safe (safeStart); meadow and forest
 * guardians a little slower, chases shorter; the super egg's guardian less fierce, and a lost super egg pays a little.
 */
const PHASE3: RunPreset = {
    ...PHASE2B,
    id: 'phase3', version: 'eggrun-phase3-1',
    instantHatch: 3,
    safeStart: { eggs: 3, newBiome: true, rest: 3 },
    chaseSpeed: { meadow: 3.4, forest: 4 },
    chaseSeconds: 4.5,
    superEgg: { ...PHASE2B.superEgg!, rage: { react: 0.6, speed: 1, seconds: 6 }, consolation: 15 },
};

/**
 * phase3 (unchanged: it played well) plus more content: four more biomes past the jungle, each with 12 animals, its own
 * guardian, scenery and a wider, branching layout (lagoon, desert, glacier, volcano). Rebirth still opens with the jungle.
 */
const PHASE4: RunPreset = {
    ...PHASE3,
    id: 'phase4', version: 'eggrun-phase4-2',
    moreBiomes: true,
    biomePower: { ...PHASE3.biomePower, lagoon: 800, desert: 1600, glacier: 3000, volcano: 5000 },
};

/** How long an egg waits to hatch under `preset` (s): 0 when eggs hatch at once. `catches`: eggs home before this one. */
export function incubateSeconds(preset: RunPreset, size: 'tiny' | 'normal' | 'giant' | 'colossal', isSuper: boolean, catches: number): number {
    const spec = preset.incubate;
    if (!spec || catches < (preset.instantHatch ?? 0)) return 0;
    return catches === 0 ? spec.first : isSuper ? spec.super : spec.seconds[size];
}

export const RUN_PRESETS: Record<RunPresetId, RunPreset> = {
    baseline: {
        id: 'baseline', version: 'eggrun-baseline-1', wakeAfter: 3, biomePower: { forest: 100, jungle: 1200 },
        firstAnimalCoins: 30, firstPrices: { luck: 100, treadmill: 300, pen: 150, shoes: 300 }, chaseSeconds: 5.5,
    },
    phase1: {
        id: 'phase1', version: 'eggrun-phase1-1', wakeAfter: 1,
        tutorialChase: { speed: 3.4, react: 0.8, maxSeconds: 8 },
        rewards: { normal: 5, heavy: 10, escaped: 3, newSpecies: 10, firstEscape: 15 },
        treadmillTier1PerSecond: 3,
        biomePower: { forest: 100, jungle: 400 },
        firstAnimalCoins: 50,
        firstPrices: { luck: 100, treadmill: 150, pen: 100, shoes: 200 },
        quickReveal: { drop: 0.35, hatch: 0.35, card: 0.6 },
        chaseSeconds: 5.5,
    },
    phase2: PHASE2,
    phase2b: PHASE2B,
    phase3: PHASE3,
    phase4: PHASE4,
};

/** What a release plays (Egg Run is the default game type: registry.ts). */
export const DEFAULT_RUN_PRESET: RunPresetId = 'phase4';

/**
 * What a biome's super egg holds: one of its three rarest species (odds 4 : 2 : 1, the rarest likeliest), a special look
 * (golden, crystal, rainbow: the last likeliest), always colossal. The same seed gives the same egg.
 */
export function superEggFor(balance: Balance, biome: string, seed: number): Resolved {
    const here = balance.species.filter(sp => sp.biome === biome).sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity));
    if (!here.length) throw new Error(`No species in biome ${biome}`);
    const top = here.slice(0, 3);
    const weights = [4, 2, 1].slice(0, top.length);
    const roll = seeded(mix(seed, 0x5be9))() * weights.reduce((a, b) => a + b, 0);
    let at = roll, species = top[0];
    for (let i = 0; i < top.length; i++) { if (at < weights[i]) { species = top[i]; break; } at -= weights[i]; }
    const looks = APPEARANCES.filter(a => a !== 'normal');
    const lookRoll = seeded(mix(seed, 0x100c))() * 6;
    const appearance = looks[lookRoll < 1 ? 0 : lookRoll < 2.5 ? 1 : 2];
    return { species: species.id, appearance, size: 'colossal' };
}

/** Carrying an egg of `size` under a preset: the speed factor and the jump height factor (0: no jump). */
export function carryFor(preset: RunPreset, size: Size, fallback: { normal: number; heavy: number }): { speed: number; jump: number } {
    const heavy = size === 'giant' || size === 'colossal';
    return {
        speed: preset.carry?.[size] ?? (heavy ? fallback.heavy : fallback.normal),
        jump: preset.jump?.[size] ?? (heavy ? 0 : 1),
    };
}

/** The preset for this page: ?preset=<id> only with ?dev, else the default. */
export function chosenRunPreset(search: string, dev: boolean): RunPreset {
    const id = dev ? new URLSearchParams(search).get('preset') : null;
    return RUN_PRESETS[(id && id in RUN_PRESETS ? id : DEFAULT_RUN_PRESET) as RunPresetId];
}

/** Egg Run's balance under a preset: a copy of `base`, only the named numbers changed. */
/** Egg Run's own upgrades past luck, treadmill and pen (the shop's last two rows). */
export const EGG_RUN_UPGRADES = {
    hatchSpeed: { cut: 0.12, costs: [250, 800, 2500, 7000, 20000, 60000, 180000, 500000] },
    coinBoost: { per: 0.1, costs: [400, 1200, 3500, 10000, 28000, 80000, 220000, 600000, 1600000, 4000000] },
    /** Colour variants (the game's ANIMALS.variants draws them): the species' own, then three rarer colours. The panda's,
     *  penguin's and polar bear's bodies are their eyes' colours (white, dark): they have just their own. */
    colorVariants: { weights: [0.6, 0.25, 0.11, 0.04], income: [1, 1.25, 1.6, 2.5], count: { panda: 1, 'king-panda': 1, penguin: 1, polar: 1,
        'emperor-penguin': 1, 'crystal-penguin': 1, 'ice-bear': 1, 'frost-king': 1 } },
};

export function eggRunBalance(base: Balance, preset: RunPreset): Balance {
    const p = preset.firstPrices;
    // (phase4: the biomes past the jungle, their animals and milestones; rebirth still with the jungle.)
    if (preset.moreBiomes) {
        base = { ...base, biomes: [...base.biomes, ...MORE_BIOMES], species: [...base.species, ...MORE_SPECIES],
            milestones: [...base.milestones, ...MORE_MILESTONES], rebirth: { ...base.rebirth, opensWith: base.biomes[base.biomes.length - 1]?.id } };
    }
    return {
        ...base,
        // (Rewards paid at delivery replace the flat power per catch.)
        powerPerCatch: preset.rewards ? 0 : base.powerPerCatch,
        biomes: base.biomes.map(b => ({ ...b, power: preset.biomePower[b.id] ?? b.power })),
        gearCosts: base.gearCosts.map((c, i) => i === 1 ? p.luck : c),
        trainingCosts: base.trainingCosts.map((c, i) => i === 1 ? p.treadmill : c),
        pens: { ...base.pens, costs: base.pens.costs.map((c, i) => i === 0 ? p.pen : c) },
        // (Only with a hatch timer: faster eggs mean nothing without one.)
        ...(preset.incubate ? { hatchSpeed: EGG_RUN_UPGRADES.hatchSpeed } : {}),
        coinBoost: EGG_RUN_UPGRADES.coinBoost,
        colorVariants: EGG_RUN_UPGRADES.colorVariants,
        milestones: base.milestones.map(m => m.id === 'first-place' ? { ...m, coins: preset.firstAnimalCoins } : m),
    };
}

/** What a delivered egg pays in power, before the rebirth multiplier (undefined rewards: 0, the catch pays instead). */
export function deliveryPower(preset: RunPreset, egg: { heavy: boolean; escaped: boolean; isNew: boolean; firstEscape: boolean; super?: boolean }): number {
    const r = preset.rewards;
    if (!r) return 0;
    return (egg.heavy ? r.heavy : r.normal) + (egg.escaped ? r.escaped : 0) + (egg.isNew ? r.newSpecies : 0) + (egg.firstEscape ? r.firstEscape : 0)
        + (egg.super ? preset.superEgg?.power ?? 0 : 0);
}

/**
 * Extra power on treadmill step `reps` (the count so far) at tier 1, so the tier pays `treadmillTier1PerSecond` with
 * whole numbers: 1 then 2 then 1... for 3/s at two steps a second. 0 at other tiers or without the setting.
 */
export function treadmillBonus(preset: RunPreset, tier: number, reps: number, perRep: number, stepsPerSecond: number): number {
    const want = preset.treadmillTier1PerSecond;
    if (tier !== 1 || want === undefined) return 0;
    const extra = want / stepsPerSecond - perRep;
    if (extra <= 0) return 0;
    const whole = Math.floor(extra);
    // (A half: every other step. Other fractions round to the nearest half.)
    return whole + (reps % 2 === 1 && extra - whole >= 0.25 ? 1 : 0);
}

/**
 * The one-time migration of a save to Egg Run's steps: undefined when the save has them already (idempotent). A save
 * from before them, already past its first eggs (2 or more), skips the gentle first chase, with no bonus.
 */
export function runProgressFor(save: Readonly<SaveData>): RunProgress | undefined {
    if (save.run) return undefined;
    return save.catches >= 2 ? { chaseIntro: 'skipped' } : {};
}
