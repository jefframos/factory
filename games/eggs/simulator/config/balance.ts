// balance.ts: every tunable number of the shared simulator (all game types), in one place. Starting values come from
// simulator-template/config/balance.json (a guess, not tested); tools/sim-economy.ts plays the first minutes against
// them. A game type may override any of it (VariantDefinition.balance), never fork the rules.

export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythical'] as const;
export type Rarity = typeof RARITIES[number];
export const APPEARANCES = ['normal', 'golden', 'crystal', 'rainbow'] as const;
export type Appearance = typeof APPEARANCES[number];
export const SIZES = ['tiny', 'normal', 'giant', 'colossal'] as const;
export type Size = typeof SIZES[number];

export interface Species {
    id: string;
    name: string;
    biome: string;
    rarity: Rarity;
    /** Coins per second when placed, before look and size. */
    income: number;
    /** Coins when sold, before look and size. */
    sell: number;
    /** Its model: one of the character package's animals (games/character/animals: ANIMAL_IDS). */
    model: string;
    /**
     * Its colours: the model's palette recoloured (games/character/animals/recolor.ts: 'body', 'accent', a cell 'c,r'
     * → '#rrggbb'). One model, several species: progression until more models come.
     */
    colors?: Readonly<Record<string, string>>;
    /** A hat on its head: the character package's (packs/block/assets/hats/<hat>.glb). */
    hat?: string;
    /** Its size against others of its model (1: as the model is). Rarer recolours stand taller. */
    scale?: number;
}

export interface Biome {
    id: string;
    name: string;
    /** Power needed to open it (training). */
    power: number;
    color: string;
}

export interface Balance {
    startCoins: number;
    startPower: number;
    /** Sanctuary pens at the start, the most, and what each next pen costs. */
    pens: { start: number; max: number; costs: number[] };
    /** Creatures you can own in all (pens + storage). */
    capacity: number;
    /** Gear tiers (lure, rod, shoes...): cost of each, tier 1 free. */
    gearCosts: number[];
    /** Catch quality from gear: each tier past 1 adds this much boost; a perfect action adds `perfect`; capped. */
    quality: { perTier: number; perfect: number; cap: number };
    /** Training tiers: cost of each (tier 1 free) and power per finished rep at each. */
    trainingCosts: number[];
    powerPerRep: number[];
    /** Egg Run's faster eggs (absent: none): each tier the hatch wait × (1 − cut); `costs[i]`: tier i + 1. */
    hatchSpeed?: { cut: number; costs: number[] };
    /** Egg Run's coin boost (absent: none): each tier +`per` of all coin income; `costs[i]`: tier i + 1. */
    coinBoost?: { per: number; costs: number[] };
    /**
     * Egg Run's colour variants (absent: none, every animal its species' one colour): variant i rolled with `weights[i]`
     * (leaning rarer with luck, as rarity does), earning and selling × `income[i]`; 0 is the species' own colour. A
     * species in `count` has only that many (one that can't be recoloured without its eyes: 1).
     */
    colorVariants?: { weights: number[]; income: number[]; count?: Record<string, number> };
    /** Power a catch gives on top (0 = training is the only way). */
    powerPerCatch: number;
    biomes: Biome[];
    species: Species[];
    rarityWeights: Record<Rarity, number>;
    appearanceWeights: Record<Appearance, number>;
    sizeWeights: Record<Size, number>;
    appearanceIncome: Record<Appearance, number>;
    sizeIncome: Record<Size, number>;
    /** Away from the game: this share of the income, for at most this long. */
    offline: { share: number; capSeconds: number };
    /** Fixed results, outside the dice: the very first catch, and a giant on this catch number. */
    guarantees: { first: { species: string; appearance: Appearance; size: Size }; giantOnCatch: number };
    /** Fixed coin rewards, each paid once. */
    milestones: Milestone[];
    /**
     * Pets that follow the player: how many at the start (+1 per rebirth, up to `maxSlots`), and each one's bonus to all
     * coin income by its rarity, times its look's factor (`look`: a golden one counts more).
     */
    follow: { slots: number; maxSlots: number; bonus: Record<Rarity, number>; look: Record<Appearance, number> };
    /**
     * Rebirth: open the last biome and have `cost` coins (× `growth` for each rebirth done) to start again with coins,
     * power, treats, training and biomes reset, animals and pens kept; each rebirth adds `income` to the coin multiplier
     * and `power` to the power multiplier (training and catches).
     */
    rebirth: { cost: number; growth: number; income: number; power: number; opensWith?: string };
    /** Playtime gifts, each session: at `at` seconds played, coins worth `income` seconds of the current income (at least `min`). */
    gifts: { at: number; min: number; income: number }[];
    /** The daily reward by streak day (day 1 is the second day played; past the last, the last again). */
    daily: { min: number; income: number }[];
}

export type MilestoneRule =
    | { kind: 'catches'; count: number }
    | { kind: 'placed'; count: number }
    | { kind: 'species'; count: number }
    | { kind: 'biome'; biome: string };

export interface Milestone { id: string; rule: MilestoneRule; coins: number }

// Species: per biome a row of four more than the last (meadow 8, then 12: the Index shows four a row) from
// library3d/files/animals/models (animal-<model>.glb: idle, walk, run, eat, dance), some reused in their own bright
// colours, taller (`scale`) the rarer they are, with a crown or such. Rarer ones wear a hat (the character package's
// hats; never PET_HATS_UNFIT). Income grows ~5x per biome.
type Row = [id: string, name: string, rarity: Rarity, income: number, extra?: { model?: string; colors?: Record<string, string>; hat?: string; scale?: number }];
const meadow: Row[] = [
    ['bunny', 'Bunny', 'common', 1], ['chick', 'Chick', 'common', 1], ['penguin', 'Penguin', 'common', 1],
    ['cat', 'Cat', 'uncommon', 1.5], ['dog', 'Dog', 'uncommon', 1.5],
    ['pig', 'Pig', 'rare', 2.5, { hat: 'Cowboy_Hat' }], ['cow', 'Cow', 'epic', 4, { hat: 'Mexican_Hat' }],
    ['royal-bunny', 'Royal Bunny', 'legendary', 7, { model: 'bunny', colors: { body: '#b58cff', '7,2': '#7a55c9' }, hat: 'Crown', scale: 1.2 }],
];
const forest: Row[] = [
    ['caterpillar', 'Caterpillar', 'common', 5], ['bee', 'Bee', 'common', 5], ['crab', 'Crab', 'common', 5],
    ['beaver', 'Beaver', 'uncommon', 7.5], ['hog', 'Hog', 'uncommon', 7.5], ['polar', 'Polar Bear', 'uncommon', 7.5],
    ['fox', 'Fox', 'rare', 12, { hat: 'Green_Hat' }],
    ['ember-fox', 'Ember Fox', 'rare', 14, { model: 'fox', colors: { '7,3': '#ff3b2e', '7,2': '#ffb02e', '5,3': '#ffe14d' }, scale: 1.1 }],
    ['deer', 'Deer', 'epic', 20, { hat: 'Viking_Hat' }],
    ['frost-deer', 'Frost Deer', 'epic', 24, { model: 'deer', colors: { '7,2': '#9fe8ff', '5,2': '#4fa8ff', '5,3': '#ffffff' }, hat: 'Santa_Hat', scale: 1.15 }],
    ['pirate-hog', 'Pirate Hog', 'legendary', 35, { model: 'hog', colors: { body: '#6fc3ff' }, hat: 'Pirate_Hat', scale: 1.2 }],
    ['queen-bee', 'Queen Bee', 'legendary', 40, { model: 'bee', colors: { '15,2': '#c77dff' }, hat: 'Crown', scale: 1.3 }],
];
const jungle: Row[] = [
    ['parrot', 'Parrot', 'common', 25], ['monkey', 'Monkey', 'common', 25],
    ['sunset-parrot', 'Sunset Parrot', 'common', 27, { model: 'parrot', colors: { '3,1': '#ff8a3c', '3,3': '#ff4f9a', '15,2': '#fff36b' } }],
    ['koala', 'Koala', 'uncommon', 38], ['panda', 'Panda', 'uncommon', 38], ['elephant', 'Elephant', 'uncommon', 40],
    ['tiger', 'Tiger', 'rare', 60, { hat: 'Viking_Hat' }], ['lion', 'Lion', 'rare', 65, { hat: 'American_Hat' }],
    ['giraffe', 'Giraffe', 'epic', 100, { hat: 'Jester_Hat' }],
    ['candy-elephant', 'Candy Elephant', 'epic', 110, { model: 'elephant', colors: { '1,2': '#ff9fd6', '13,3': '#7fe0c0' }, hat: 'Chef_Hat', scale: 1.15 }],
    ['king-panda', 'King Panda', 'legendary', 175, { model: 'panda', colors: { '3,2': '#ffa3d8' }, hat: 'Crown', scale: 1.2 }],
    ['fire-lion', 'Fire Lion', 'legendary', 190, { model: 'lion', colors: { '15,2': '#ff5a2e', '5,2': '#ffd23a', '5,3': '#ffe0a0' }, hat: 'Viking_Hat', scale: 1.3 }],
];
// More biomes past the jungle (Egg Run's phase4 preset adds them: MORE_BIOMES). The lagoon sits between the jungle and
// the desert (~2.2x each way); the others ~5x the last. Every animal is a
// library model in a biome's own colours (palette cells: ANIMALS.roles), the rarer ones with a hat.
const lagoon: Row[] = [
    ['clownfish', 'Clownfish', 'common', 55, { model: 'fish', colors: { '7,3': '#ff7a1a' } }],
    ['beach-crab', 'Beach Crab', 'common', 55, { model: 'crab', colors: { '3,1': '#ff8a5c', '9,3': '#ffd0b0' } }],
    ['tide-chick', 'Tide Chick', 'common', 58, { model: 'chick', colors: { '15,2': '#7fe0e8', '7,3': '#ffb02e' } }],
    ['otter', 'Otter', 'uncommon', 85, { model: 'beaver', colors: { '5,2': '#8a5a3a', '7,2': '#5a3a20', '5,3': '#f0dcc0' } }],
    ['surf-dog', 'Surf Dog', 'uncommon', 85, { model: 'dog', colors: { '5,2': '#4fc8e0', '5,3': '#ffffff' } }],
    ['pufferfish', 'Pufferfish', 'uncommon', 90, { model: 'fish', colors: { '7,3': '#ffd23f' } }],
    ['flamingo', 'Flamingo', 'rare', 135, { model: 'parrot', colors: { '3,1': '#ff8fc8', '3,3': '#ff5aa8', '15,2': '#ffe0f0' }, hat: 'Mexican_Hat' }],
    ['sea-lion', 'Sea Lion', 'rare', 145, { model: 'lion', colors: { '15,2': '#7a8ea0', '5,2': '#4a5a6a', '5,3': '#d6e4ee' }, hat: 'Pirate_Hat' }],
    ['koi', 'Koi', 'epic', 220, { model: 'fish', colors: { '7,3': '#f4f4f8' }, hat: 'Chef_Hat', scale: 1.1 }],
    ['pirate-monkey', 'Pirate Monkey', 'epic', 235, { model: 'monkey', colors: { '5,2': '#2fb3b0', '5,3': '#e6fff6' }, hat: 'Pirate_Hat', scale: 1.15 }],
    ['golden-koi', 'Golden Koi', 'legendary', 400, { model: 'fish', colors: { '7,3': '#ffc23a' }, hat: 'Crown', scale: 1.3 }],
    ['captain-crab', 'Captain Crab', 'legendary', 430, { model: 'crab', colors: { '3,1': '#3d7bff', '9,3': '#ffd23f' }, hat: 'Pirate_Hat', scale: 1.3 }],
];
const desert: Row[] = [
    ['sand-bunny', 'Sand Bunny', 'common', 125, { model: 'bunny', colors: { '5,2': '#e8c27a', '7,2': '#c98f4a', '5,3': '#fff2d6' } }],
    ['fennec-fox', 'Fennec Fox', 'common', 125, { model: 'fox', colors: { '7,3': '#f2c58a', '7,2': '#d08a4a', '5,3': '#fff1dc' } }],
    ['scorpion', 'Scorpion', 'common', 130, { model: 'crab', colors: { '3,1': '#d9a441', '9,3': '#7a4a12' } }],
    ['dune-cat', 'Dune Cat', 'uncommon', 190, { model: 'cat', colors: { '13,3': '#e0b070', '1,2': '#fff0d0' } }],
    ['warthog', 'Warthog', 'uncommon', 190, { model: 'hog', colors: { '5,2': '#c98f4a', '5,3': '#f5dcb0' } }],
    ['gila-worm', 'Gila Worm', 'uncommon', 200, { model: 'caterpillar', colors: { '13,2': '#ff8a3c', '15,2': '#2b2d6b' } }],
    ['sand-lion', 'Sand Lion', 'rare', 300, { model: 'lion', colors: { '15,2': '#e8c27a', '5,2': '#a0601e', '5,3': '#fff1d0' }, hat: 'Cowboy_Hat' }],
    ['cactus-chick', 'Cactus Chick', 'rare', 320, { model: 'chick', colors: { '15,2': '#7fbf4f', '7,3': '#ff6fb1' }, hat: 'Mexican_Hat' }],
    ['sun-giraffe', 'Sun Giraffe', 'epic', 500, { model: 'giraffe', colors: { '15,2': '#ffd23f', '5,2': '#ff8a2b', '5,3': '#fff3c0' }, hat: 'Hard_Hat' }],
    ['pharaoh-cat', 'Pharaoh Cat', 'epic', 550, { model: 'cat', colors: { '13,3': '#2b2d6b', '1,2': '#ffd23f' }, hat: 'American_Hat', scale: 1.15 }],
    ['golden-scorpion', 'Golden Scorpion', 'legendary', 875, { model: 'crab', colors: { '3,1': '#ffd23f', '9,3': '#ff8a2b' }, hat: 'Crown', scale: 1.3 }],
    ['mirage-fox', 'Mirage Fox', 'legendary', 950, { model: 'fox', colors: { '7,3': '#7fe0ff', '7,2': '#c77dff', '5,3': '#ffffff' }, hat: 'Jester_Hat', scale: 1.25 }],
];
const glacier: Row[] = [
    ['snow-bunny', 'Snow Bunny', 'common', 625, { model: 'bunny', colors: { '5,2': '#f4f8ff', '7,2': '#9fd4ff', '5,3': '#ffffff' } }],
    ['emperor-penguin', 'Emperor Penguin', 'common', 625, { model: 'penguin', colors: { '7,3': '#ffd23f' } }],
    ['arctic-fox', 'Arctic Fox', 'common', 650, { model: 'fox', colors: { '7,3': '#f4f8ff', '7,2': '#b8c8e0', '5,3': '#ffffff' } }],
    ['snow-chick', 'Snow Chick', 'uncommon', 940, { model: 'chick', colors: { '15,2': '#e8f4ff', '7,3': '#7fd0ff' } }],
    ['husky', 'Husky', 'uncommon', 950, { model: 'dog', colors: { '5,2': '#8a9ab0', '5,3': '#ffffff' } }],
    ['walrus', 'Walrus', 'uncommon', 960, { model: 'hog', colors: { '5,2': '#a0705a', '5,3': '#e0c0a0' } }],
    ['ice-bear', 'Ice Bear', 'rare', 1500, { model: 'polar', colors: { '1,2': '#bfeaff' }, hat: 'Viking_Hat' }],
    ['reindeer', 'Reindeer', 'rare', 1600, { model: 'deer', colors: { '7,2': '#8a5a3a', '5,2': '#5a3a20', '5,3': '#f5e6d0' }, hat: 'Santa_Hat' }],
    ['mammoth', 'Mammoth', 'epic', 2500, { model: 'elephant', colors: { '1,2': '#8a5a3a', '13,3': '#5a3a20' }, hat: 'Viking_Hat' }],
    ['aurora-cat', 'Aurora Cat', 'epic', 2700, { model: 'cat', colors: { '13,3': '#7fe0c0', '1,2': '#c77dff' }, hat: 'Jester_Hat', scale: 1.15 }],
    ['crystal-penguin', 'Crystal Penguin', 'legendary', 4400, { model: 'penguin', colors: { '7,3': '#7fd0ff' }, hat: 'Crown', scale: 1.25 }],
    ['frost-king', 'Frost King', 'legendary', 4750, { model: 'polar', colors: { '1,2': '#9fd4ff' }, hat: 'Crown', scale: 1.3 }],
];
const volcano: Row[] = [
    ['ember-bunny', 'Ember Bunny', 'common', 3100, { model: 'bunny', colors: { '5,2': '#ff5a3c', '7,2': '#8a1f12', '5,3': '#ffd0a0' } }],
    ['lava-crab', 'Lava Crab', 'common', 3100, { model: 'crab', colors: { '3,1': '#ff4f1a', '9,3': '#3a1a12' } }],
    ['ash-cat', 'Ash Cat', 'common', 3200, { model: 'cat', colors: { '13,3': '#4a4a52', '1,2': '#ff8a3c' } }],
    ['magma-pig', 'Magma Pig', 'uncommon', 4700, { model: 'pig', colors: { '1,3': '#ff6a2e', '5,2': '#5a1608' } }],
    ['cinder-dog', 'Cinder Dog', 'uncommon', 4700, { model: 'dog', colors: { '5,2': '#3a3c46', '5,3': '#ff8a3c' } }],
    ['fire-worm', 'Fire Worm', 'uncommon', 4800, { model: 'caterpillar', colors: { '13,2': '#ff4f1a', '15,2': '#ffd23f' } }],
    ['obsidian-boar', 'Obsidian Boar', 'rare', 7500, { model: 'hog', colors: { '5,2': '#24252c', '5,3': '#ff5a2e' }, hat: 'Hard_Hat' }],
    ['phoenix', 'Phoenix', 'rare', 8000, { model: 'parrot', colors: { '3,1': '#ff4f1a', '3,3': '#ffd23f', '15,2': '#ff8a2b' }, scale: 1.1 }],
    ['magma-mammoth', 'Magma Mammoth', 'epic', 12500, { model: 'elephant', colors: { '1,2': '#5a1608', '13,3': '#ff6a2e' }, hat: 'Viking_Hat' }],
    ['inferno-tiger', 'Inferno Tiger', 'epic', 13500, { model: 'tiger', colors: { '7,3': '#ff4f1a', '5,3': '#3a1a12' }, hat: 'Fireman_Hat', scale: 1.15 }],
    ['volcano-king', 'Volcano King', 'legendary', 22000, { model: 'lion', colors: { '15,2': '#3a1a12', '5,2': '#ff4f1a', '5,3': '#ffd23f' }, hat: 'Crown', scale: 1.3 }],
    ['blaze-giraffe', 'Blaze Giraffe', 'legendary', 24000, { model: 'giraffe', colors: { '15,2': '#ff6a2e', '5,2': '#5a1608', '5,3': '#ffd23f' }, hat: 'Fireman_Hat', scale: 1.25 }],
];
/** The block character's hats that don't sit on an animal's head (their shapes): never on a species. */
export const PET_HATS_UNFIT = ['Armor_Hat', 'Boxing_Hat', 'Warrior_Hat'];
const species = (biome: string, list: Row[]): Species[] =>
    list.map(([id, name, rarity, income, extra]) => ({ id, name, biome, rarity, income, sell: income * 5, model: extra?.model ?? id, colors: extra?.colors, hat: extra?.hat, scale: extra?.scale }));

export const BALANCE: Balance = {
    startCoins: 0,
    startPower: 0,
    pens: { start: 4, max: 30, costs: [150, 350, 800, 1800, 4000, 8000, 16000, 32000, 65000, 130000, 250000, 450000, 800000, 1400000, 2400000, 4000000,
        6000000, 9000000, 13000000, 19000000, 27000000, 38000000, 52000000, 70000000, 95000000, 125000000] },
    capacity: 60,
    gearCosts: [0, 100, 500, 2000, 7000, 25000, 90000, 320000, 1100000, 3500000],
    quality: { perTier: 0.08, perfect: 0.2, cap: 0.8 },
    trainingCosts: [0, 300, 1800, 7500, 28000, 100000, 380000, 1300000],
    powerPerRep: [1, 2, 3, 5, 8, 12, 18, 25],
    powerPerCatch: 2,
    biomes: [
        { id: 'meadow', name: 'Meadow', power: 0, color: '#9fd66b' },
        { id: 'forest', name: 'Forest', power: 100, color: '#4f8f46' },
        { id: 'jungle', name: 'Jungle', power: 1200, color: '#2f9e7a' },
    ],
    species: [...species('meadow', meadow), ...species('forest', forest), ...species('jungle', jungle)],
    rarityWeights: { common: 50, uncommon: 27, rare: 15, epic: 6, legendary: 1.8, mythical: 0.2 },
    appearanceWeights: { normal: 85, golden: 10, crystal: 4, rainbow: 1 },
    sizeWeights: { tiny: 15, normal: 75, giant: 9, colossal: 1 },
    appearanceIncome: { normal: 1, golden: 2, crystal: 3, rainbow: 5 },
    sizeIncome: { tiny: 0.75, normal: 1, giant: 2, colossal: 4 },
    offline: { share: 0.25, capSeconds: 7200 },
    guarantees: { first: { species: 'bunny', appearance: 'normal', size: 'normal' }, giantOnCatch: 10 },
    milestones: [
        { id: 'first-place', rule: { kind: 'placed', count: 1 }, coins: 30 },
        { id: 'catches-5', rule: { kind: 'catches', count: 5 }, coins: 40 },
        { id: 'species-3', rule: { kind: 'species', count: 3 }, coins: 60 },
        { id: 'species-6', rule: { kind: 'species', count: 6 }, coins: 150 },
        { id: 'forest', rule: { kind: 'biome', biome: 'forest' }, coins: 100 },
        { id: 'species-12', rule: { kind: 'species', count: 12 }, coins: 1500 },
        { id: 'jungle', rule: { kind: 'biome', biome: 'jungle' }, coins: 1000 },
        { id: 'species-24', rule: { kind: 'species', count: 24 }, coins: 20000 },
        { id: 'species-32', rule: { kind: 'species', count: 32 }, coins: 60000 },
    ],
    follow: {
        slots: 3, maxSlots: 6,
        bonus: { common: 0.02, uncommon: 0.03, rare: 0.05, epic: 0.08, legendary: 0.12, mythical: 0.2 },
        look: { normal: 1, golden: 1.5, crystal: 2, rainbow: 3 },
    },
    rebirth: { cost: 1500000, growth: 3, income: 0.5, power: 0.25 },
    gifts: [
        { at: 60, min: 20, income: 5 }, { at: 180, min: 50, income: 8 }, { at: 300, min: 100, income: 15 },
        { at: 600, min: 250, income: 20 }, { at: 900, min: 500, income: 25 }, { at: 1500, min: 1200, income: 30 },
        { at: 2400, min: 3000, income: 40 },
    ],
    daily: [
        { min: 100, income: 30 }, { min: 200, income: 40 }, { min: 350, income: 50 }, { min: 500, income: 60 },
        { min: 800, income: 75 }, { min: 1200, income: 90 }, { min: 2500, income: 150 },
    ],
};

/** The biomes past the jungle (Egg Run's phase4: eggRunBalance adds them, their power the preset's), their animals,
 *  and the milestones for them. */
export const MORE_BIOMES: Biome[] = [
    { id: 'lagoon', name: 'Lagoon', power: 1500, color: '#f3e3b3' },
    { id: 'desert', name: 'Desert', power: 2000, color: '#e6c27a' },
    { id: 'glacier', name: 'Glacier', power: 4000, color: '#d8ecf6' },
    { id: 'volcano', name: 'Volcano', power: 8000, color: '#5a3a34' },
];
export const MORE_SPECIES: Species[] = [...species('lagoon', lagoon), ...species('desert', desert), ...species('glacier', glacier), ...species('volcano', volcano)];
export const MORE_MILESTONES: Milestone[] = [
    { id: 'lagoon', rule: { kind: 'biome', biome: 'lagoon' }, coins: 3000 },
    { id: 'desert', rule: { kind: 'biome', biome: 'desert' }, coins: 10000 },
    { id: 'species-44', rule: { kind: 'species', count: 44 }, coins: 200000 },
    { id: 'glacier', rule: { kind: 'biome', biome: 'glacier' }, coins: 50000 },
    { id: 'species-56', rule: { kind: 'species', count: 56 }, coins: 1000000 },
    { id: 'volcano', rule: { kind: 'biome', biome: 'volcano' }, coins: 250000 },
    { id: 'species-68', rule: { kind: 'species', count: 68 }, coins: 5000000 },
    { id: 'species-80', rule: { kind: 'species', count: 80 }, coins: 15000000 },
];

/** Startup check: throws on the first broken rule, naming it. */
export function validateBalance(b: Balance): void {
    const fail = (why: string) => { throw new Error(`Balance: ${why}`); };
    const positive = (n: number, what: string) => { if (!Number.isFinite(n) || n < 0) fail(`${what} must be a finite number >= 0 (${n})`); };
    const rising = (list: number[], what: string) => {
        list.forEach((n, i) => { positive(n, `${what}[${i}]`); if (i && n <= list[i - 1]) fail(`${what} must rise (${list.join(',')})`); });
    };
    rising(b.gearCosts, 'gearCosts');
    rising(b.trainingCosts, 'trainingCosts');
    rising(b.powerPerRep, 'powerPerRep');
    rising(b.pens.costs, 'pens.costs');
    if (b.hatchSpeed) rising(b.hatchSpeed.costs, 'hatchSpeed.costs');
    if (b.coinBoost) rising(b.coinBoost.costs, 'coinBoost.costs');
    if (b.trainingCosts.length !== b.powerPerRep.length) fail('trainingCosts and powerPerRep need one entry per tier');
    if (b.pens.start + b.pens.costs.length !== b.pens.max) fail('pens.start + pens.costs must reach pens.max');
    if (b.capacity < b.pens.max) fail('capacity must hold at least a full sanctuary');
    rising(b.biomes.map(x => x.power), 'biome power');
    if (b.biomes[0]?.power !== 0) fail('the first biome must be open from the start');
    const ids = new Set<string>();
    for (const s of b.species) {
        if (ids.has(s.id)) fail(`duplicate species ${s.id}`);
        ids.add(s.id);
        if (!b.biomes.some(x => x.id === s.biome)) fail(`${s.id}: unknown biome ${s.biome}`);
        if (!(s.income > 0)) fail(`${s.id}: income must be > 0`);
        positive(s.sell, `${s.id}.sell`);
    }
    for (const biome of b.biomes) if (!b.species.some(s => s.biome === biome.id)) fail(`biome ${biome.id} has no species`);
    for (const s of b.species) if (s.hat && PET_HATS_UNFIT.includes(s.hat)) fail(`${s.id}: the ${s.hat} doesn't fit an animal`);
    if (!ids.has(b.guarantees.first.species)) fail('the first catch must be a known species');
    for (const weights of [b.rarityWeights, b.appearanceWeights, b.sizeWeights] as Record<string, number>[]) {
        let sum = 0;
        for (const [k, w] of Object.entries(weights)) { positive(w, `weight ${k}`); sum += w; }
        if (!(sum > 0)) fail('a weight table sums to zero');
    }
    if (b.follow.slots < 1 || b.follow.maxSlots < b.follow.slots) fail('follow slots: at least 1, maxSlots >= slots');
    for (const r of RARITIES) positive(b.follow.bonus[r], `follow.bonus.${r}`);
    for (const a of APPEARANCES) positive(b.follow.look[a], `follow.look.${a}`);
    if (!(b.rebirth.cost > 0) || !(b.rebirth.growth >= 1)) fail('rebirth: cost > 0, growth >= 1');
    if (b.rebirth.opensWith !== undefined && !b.biomes.some(x => x.id === b.rebirth.opensWith)) fail(`rebirth.opensWith: unknown biome ${b.rebirth.opensWith}`);
    positive(b.rebirth.income, 'rebirth.income');
    positive(b.rebirth.power, 'rebirth.power');
    rising(b.gifts.map(g => g.at), 'gift times');
    if (!b.daily.length) fail('daily needs at least one day');
    const milestoneIds = new Set<string>();
    for (const m of b.milestones) {
        if (milestoneIds.has(m.id)) fail(`duplicate milestone ${m.id}`);
        milestoneIds.add(m.id);
        positive(m.coins, `milestone ${m.id}`);
    }
}
