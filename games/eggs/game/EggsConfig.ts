// EggsConfig.ts: the game's tunable numbers, in one place (the economy's are in simulator/config/balance.ts).
// Every EGGS_FX key shows as an on/off switch in the dev panel (?dev).

import type { AuraId } from '../../character/customization/catalog';
import type { HudLandscape } from '../../character/game/PlayHud';
import type { Rarity } from '../simulator/config/balance';

/**
 * Wide screens (landscape): the shared HUD's wide layout (the top bar and the bottom bars smaller, the stick placed by
 * the screen's height, as in the lava game), and this game's own bottom controls (action button, meter, reveal card,
 * toasts) scaled by `bottom`. Portrait keeps the original layout.
 */
export const WIDE = {
    hud: { toolbar: 0.68, bars: 0.72, jump: { size: 0.3, up: 0.25, in: 0.2 }, stick: { up: 0.25, in: 0.25, scale: 1 } } as HudLandscape,
    bottom: 0.78,
};

/** The follow camera: field of view, how far behind, how far down it looks (radians). */
export const CAMERA = { fov: 55, distance: 7.5, pitch: 0.42, flightDistance: 10, flightPitch: 0.5, revealDistance: 5.5, revealPitch: 0.36 };

/** The field: half its size (m), the grass, and how far below it a fall puts you back at the start. */
export const GROUND = { half: 90, color: '#86c45e', fallOut: -10 };

/** Where the player starts (on the throw pad), facing down the lane (+z). */
export const SPAWN = { at: [0, 0, 1.5] as [number, number, number], heading: 0 };

/**
 * The hub (metres). The lane runs down +z from the throw pad. The start view (behind the player, looking down the lane)
 * shows everything: the treat stand and, further on, the training bar on the left of the screen (+x), the pens ahead on the
 * right (-x; more pens fill in behind them, -z). Each a few seconds' walk.
 */
export const HUB = {
    pad: { x: 0, z: 2, radius: 1.8 },
    /** Where the lane's first biome starts, how long each biome is, how wide. */
    lane: { start: 12, length: 30, width: 18 },
    /** The one big pen every placed animal shares (its middle, size), its spots `spacing` apart (each bought spot one more
     *  animal; they wander the whole pen together), and the gate's width on the side facing the hub (+x). */
    pens: { x: -12, z: -0.5, width: 15, depth: 18, spacing: 3, gate: 3 },
    /** The stand faces the pad (-x); you shop stepping into the green circle `front` m in front of it, `reach` m across
     *  (clear of the counter, which is solid). */
    shop: { x: 10.5, z: 2.5, front: 1.95, reach: 1.15, vendorSeed: 7 },
    /** Left of the throw (out of the treat's way) and past the stand: the walk from the pad doesn't cross its spot. */
    training: { x: 7.5, z: 8.6, reach: 2.2 },
    /** Where the player can walk: rocky mountains on three sides, a low fence across the front (the lane stays in view). */
    bounds: { left: -28, right: 16.5, back: -24.5, front: 11.2 },
};

/** The throw: the meter, the flight, the egg's way back, the hatch (seconds; m/s). */
export const LAUNCH = {
    /** One sweep of the meter, 0 → full (it goes back and forth). */
    meterSweep: 0.85,
    /** At or above this on the meter: a perfect throw (best quality). */
    perfect: 0.86,
    /** The weakest throw still goes this share of the way (always past the meadow's start). */
    minReach: 0.35,
    windup: 0.22,
    flightBase: 0.75,
    flightPerMetre: 0.016,
    arcHeight: 0.32,
    pop: 0.35,
    returnTime: 1.05,
    hatch: 0.55,
    /** After the hatch, the camera stays on the new animal this long before going back to the player. */
    show: 1.7,
    /** Taps during the flight (after the first catch) speed it up this much. */
    skipSpeed: 4,
    /** The reveal card's time on screen. */
    revealTime: 2.2,
};

/** One training rep (seconds); holding the button chains them. */
export const TRAINING = { rep: 0.42 };

/** Animal sizes (metres tall at each size) and how they amble in their pen. */
export const ANIMALS = {
    height: { tiny: 0.55, normal: 0.8, giant: 1.35, colossal: 1.9 } as Record<string, number>,
    wander: { speed: 0.7, pause: [1.2, 3.5] as [number, number] },
    /**
     * Each species' own bright colours (a collectable, not a farm): palette recolours (the package's recolor.ts: faces
     * moved to other swatches, never a tint), by cell. Never the eyes' cells, 3,2 (white) and 15,3 (dark), shared by
     * every model (so the panda keeps its look, and the bee's black). A species' own `colors` (the legendaries) win.
     * Cells per model: `node tools/models/recolor-palette.mjs library3d/files/animals/models/animal-<id>.glb --list`.
     */
    colors: {
        bunny: { '5,2': '#ff9fd6', '7,2': '#ff6f9c', '5,3': '#ffe3f2' },
        chick: { '15,2': '#ffe14d', '7,3': '#ff8a3c' },
        cat: { '13,3': '#7fd0ff', '1,2': '#d6f3ff' },
        dog: { '5,2': '#7fe0c0', '5,3': '#e6fff6' },
        pig: { '1,3': '#ff7ad9', '5,2': '#c94fa8' },
        cow: { '5,3': '#c9a3ff', '5,2': '#7a55c9' },
        caterpillar: { '13,2': '#9be15d', '15,2': '#ff6f9c' },
        bee: { '15,2': '#ffe14d' },
        beaver: { '5,2': '#2fb3b0', '7,2': '#1f7f8f', '5,3': '#c8f5ef' },
        hog: { '5,2': '#ff9a3c', '5,3': '#ffe2c0' },
        fox: { '7,3': '#ff5a3c', '7,2': '#b8283a', '5,3': '#fff0e0' },
        deer: { '7,2': '#a77bff', '5,2': '#7a4fe0', '5,3': '#efe0ff' },
        parrot: { '3,1': '#ff3b5c', '3,3': '#3d7bff', '15,2': '#ffe14d' },
        monkey: { '5,2': '#ffb02e', '5,3': '#fff0c8', '1,3': '#ff9fd6' },
        koala: { '13,3': '#c9a3ff', '1,2': '#f0e6ff' },
        tiger: { '7,3': '#ff4f9a', '5,3': '#ffe0ef' },
        giraffe: { '15,2': '#9be15d', '5,2': '#2f9e5a', '5,3': '#e8ffd0' },
        penguin: { '7,3': '#ffb02e' },
        crab: { '3,1': '#ff4f6d', '9,3': '#b8283a' },
        polar: { '1,2': '#7fd0ff' },
        elephant: { '1,2': '#7fb8ff', '13,3': '#3d6fd6' },
        lion: { '15,2': '#ffc23a', '5,2': '#ff6a2e', '5,3': '#fff0c8' },
        fish: { '7,3': '#ff7a1a' },
    } as Record<string, Record<string, string>>,
    /**
     * Colour variants (Egg Run: Balance.colorVariants rolls 0..3): 0 is the species' own colours (above), 1..3 these
     * themes, painted on each model's parts (`roles`: its body, accent and belly cells, never the eyes'). The variant's
     * rarity (and income) rises with its number: the last is the rarest.
     */
    themes: {
        White: { body: '#f4f4f8', accent: '#c9cbd6', belly: '#ffffff' },
        Pink: { body: '#ff9fd6', accent: '#ff6f9c', belly: '#ffe3f2' },
        Blue: { body: '#5aa8ff', accent: '#2f6fd6', belly: '#d6ecff' },
        Mint: { body: '#7fe0c0', accent: '#2fb38a', belly: '#e6fff6' },
        Purple: { body: '#a77bff', accent: '#6b4fd0', belly: '#efe0ff' },
        Black: { body: '#3a3c46', accent: '#24252c', belly: '#8a8d99' },
        Orange: { body: '#ff9a3c', accent: '#d0602a', belly: '#ffe2c0' },
        Red: { body: '#ff5a5a', accent: '#b8283a', belly: '#ffe0e0' },
    } as Record<string, { body: string; accent: string; belly: string }>,
    /** Each model's parts, by palette cell (`node tools/models/recolor-palette.mjs ... --list`); none: it can't be recoloured. */
    roles: {
        bunny: { body: '5,2', accent: '7,2', belly: '5,3' }, chick: { body: '15,2' }, cat: { body: '13,3', belly: '1,2' },
        dog: { body: '5,2', belly: '5,3' }, pig: { body: '1,3', accent: '5,2' }, cow: { body: '5,3', accent: '5,2' },
        caterpillar: { body: '13,2', accent: '15,2' }, bee: { body: '15,2' }, beaver: { body: '5,2', accent: '7,2', belly: '5,3' },
        hog: { body: '5,2', belly: '5,3' }, fox: { body: '7,3', accent: '7,2', belly: '5,3' }, deer: { body: '7,2', accent: '5,2', belly: '5,3' },
        parrot: { body: '3,1', accent: '3,3' }, monkey: { body: '5,2', belly: '5,3' }, koala: { body: '13,3', belly: '1,2' },
        tiger: { body: '7,3', belly: '5,3' }, giraffe: { body: '15,2', accent: '5,2', belly: '5,3' },
        crab: { body: '3,1', accent: '9,3' }, fish: { body: '7,3' }, elephant: { body: '1,2', accent: '13,3' }, lion: { body: '15,2', accent: '5,2', belly: '5,3' },
    } as Record<string, { body: string; accent?: string; belly?: string }>,
    /** Each species' three other colours (variants 1, 2, 3: ever rarer). The panda's only colours are its eyes': none. */
    variants: {
        bunny: ['White', 'Blue', 'Black'], chick: ['White', 'Pink', 'Blue'], cat: ['White', 'Black', 'Orange'],
        dog: ['White', 'Black', 'Purple'], pig: ['White', 'Black', 'Blue'], cow: ['Black', 'Pink', 'Mint'],
        'royal-bunny': ['White', 'Pink', 'Blue'],
        caterpillar: ['Pink', 'Blue', 'Purple'], bee: ['Pink', 'Blue', 'Mint'], beaver: ['White', 'Orange', 'Purple'],
        hog: ['White', 'Pink', 'Black'], fox: ['White', 'Blue', 'Purple'], deer: ['White', 'Pink', 'Mint'],
        'pirate-hog': ['Red', 'Mint', 'Black'],
        parrot: ['Mint', 'Purple', 'Orange'], monkey: ['White', 'Pink', 'Blue'], koala: ['White', 'Pink', 'Mint'],
        tiger: ['White', 'Blue', 'Orange'], giraffe: ['Pink', 'Blue', 'Purple'],
        crab: ['Blue', 'Purple', 'Mint'], 'ember-fox': ['Pink', 'Purple', 'Black'], 'frost-deer': ['White', 'Purple', 'Black'],
        'queen-bee': ['Pink', 'Mint', 'Red'], 'sunset-parrot': ['Blue', 'Pink', 'Black'], elephant: ['Pink', 'Purple', 'White'],
        lion: ['White', 'Purple', 'Black'], 'candy-elephant': ['Blue', 'Orange', 'Black'], 'fire-lion': ['Blue', 'Purple', 'Black'],
        // (phase4's biomes. The penguins and bears have just their own colours.)
        clownfish: ['Blue', 'Pink', 'Purple'], 'beach-crab': ['Blue', 'Mint', 'Purple'], 'tide-chick': ['Pink', 'White', 'Purple'],
        otter: ['White', 'Black', 'Mint'], 'surf-dog': ['White', 'Orange', 'Purple'], pufferfish: ['Pink', 'Mint', 'Blue'],
        flamingo: ['White', 'Mint', 'Purple'], 'sea-lion': ['White', 'Blue', 'Black'], koi: ['Red', 'Black', 'Purple'],
        'pirate-monkey': ['Red', 'Purple', 'Black'], 'golden-koi': ['Pink', 'Blue', 'Purple'], 'captain-crab': ['Red', 'Purple', 'Black'],
        'sand-bunny': ['White', 'Pink', 'Purple'], 'fennec-fox': ['White', 'Orange', 'Black'], scorpion: ['Black', 'Red', 'Blue'],
        'dune-cat': ['White', 'Orange', 'Black'], warthog: ['Black', 'Pink', 'Mint'], 'gila-worm': ['Pink', 'Mint', 'Purple'],
        'sand-lion': ['White', 'Orange', 'Black'], 'cactus-chick': ['Pink', 'Blue', 'Purple'], 'sun-giraffe': ['Pink', 'Mint', 'Purple'],
        'pharaoh-cat': ['White', 'Purple', 'Red'], 'golden-scorpion': ['Blue', 'Purple', 'Black'], 'mirage-fox': ['Pink', 'Mint', 'Black'],
        'snow-bunny': ['Blue', 'Pink', 'Purple'], 'arctic-fox': ['Blue', 'Purple', 'Black'], 'snow-chick': ['Blue', 'Pink', 'Mint'],
        husky: ['White', 'Black', 'Blue'], walrus: ['White', 'Pink', 'Purple'], reindeer: ['White', 'Red', 'Mint'],
        mammoth: ['White', 'Blue', 'Purple'], 'aurora-cat': ['Pink', 'Blue', 'Black'],
        'ember-bunny': ['Black', 'Purple', 'White'], 'lava-crab': ['Black', 'Purple', 'Blue'], 'ash-cat': ['White', 'Orange', 'Purple'],
        'magma-pig': ['Black', 'Purple', 'Mint'], 'cinder-dog': ['White', 'Red', 'Blue'], 'fire-worm': ['Purple', 'Mint', 'Blue'],
        'obsidian-boar': ['Red', 'Purple', 'White'], phoenix: ['Blue', 'Purple', 'Mint'], 'magma-mammoth': ['Black', 'Purple', 'Blue'],
        'inferno-tiger': ['Black', 'Purple', 'White'], 'volcano-king': ['White', 'Purple', 'Blue'], 'blaze-giraffe': ['Blue', 'Purple', 'Black'],
    } as Record<string, string[]>,
    /** A rim of light round rarer animals (fresnel), by rarity; none for common and uncommon. EGGS_FX.rarityGlow. */
    rim: { rare: '#4fa8ff', epic: '#c77dff', legendary: '#ffc23a', mythical: '#ff4f6d' } as Record<string, string>,
    rimStrength: 0.7,
};

/** A colour variant's name (undefined: 0, the species' own, or one it hasn't). */
export function variantName(species: { id: string }, variant: number | undefined): string | undefined {
    return variant ? ANIMALS.variants[species.id]?.[variant - 1] : undefined;
}

/** The palette recolour for a species in a colour variant (0: its own colours, or none). */
export function variantColors(species: { id: string; model: string; colors?: Readonly<Record<string, string>> }, variant: number | undefined):
    Record<string, string> | undefined {
    const own = species.colors ?? ANIMALS.colors[species.model];
    const theme = ANIMALS.themes[variantName(species, variant) ?? ''], roles = ANIMALS.roles[species.model];
    if (!theme || !roles) return own;
    const map: Record<string, string> = { [roles.body]: theme.body };
    if (roles.accent) map[roles.accent] = theme.accent;
    if (roles.belly) map[roles.belly] = theme.belly;
    return map;
}

/**
 * Pets following someone (game/world/Followers.ts): their size against the pens' animals, their spots behind the owner
 * ([sideways, behind] metres, in order), how fast they catch up (per metre behind, at most), past how far they jump
 * straight there, and their hop.
 */
export const FOLLOW = {
    scale: 0.75,
    formation: [[-0.9, 1.2], [0.9, 1.2], [0, 2], [-1.5, 2.3], [1.5, 2.3], [0, 3]] as [number, number][],
    catchUp: 4, maxSpeed: 9, snap: 12, hop: 0.1,
};

/**
 * The made-up players (game/world/FakePlayers.ts): how many at once, seconds between arrivals, how long each stays,
 * waits at a spot and trains, how fast they walk, up to how many pets each, their name tags.
 */
export const FAKE_PLAYERS = {
    count: 3,
    arriveEvery: [4, 12] as [number, number],
    stay: [60, 150] as [number, number],
    wait: [2.5, 7] as [number, number],
    train: [4, 9] as [number, number],
    speed: 3.2,
    maxPets: 3,
    tagHeight: 2.35,
    tagRange: 22,
    /** Egg Run: the share of their egg trips caught on the way home (they vanish, back at the hub with nothing). */
    caught: 0.35,
    /** Seconds walking without getting nearer where it's going (stuck on something): it's sent back to the hub. */
    stuck: 5,
    /** Seconds between rivals turning up (each only once its character is loaded), and the most the first waits for
     *  the player's own loads (the first animal, the guardians) before coming anyway. */
    rivalEvery: 1, beginBy: 8,
    /** On phones (35% of them under 45 fps): fewer people, fewer pets each. */
    touch: { count: 2, maxPets: 2 },
};

/**
 * Egg Run (game/EggRun.ts): nests down the lane, an egg on each (its look and size showing), a guardian per biome.
 * Distances in metres, speeds in m/s, times in seconds. The player runs at the controller's 4.5 m/s times runSpeed(power):
 * power is speed here, earned on the treadmill (the training tier is the treadmill's: faster belt, more per step).
 */
/** Egg Run's lane (Launch keeps HUB.lane): where its first biome starts, each biome's length, its width. Wide open, as the
 *  Roblox egg games' fields are (was 18 × 30 m: crowded, nowhere to circle round a guardian). */
const RUN_LANE = { start: 12, length: 40, width: 30 };

/** The climbing's sizes (each biome places its own, BIOME_PLANS): the jump course's four pillars (one a jump higher than
 *  the last, 1 m apart: `gap` from one's start to the next's), the tower and the hop block `hopBefore` m in front of it. */
const COURSE = { size: 1.6, gap: 2.6, pillars: 4, tower: 2, hop: { size: 1.4, before: 2.2, h: 1 } };

export const RUN = {
    /** After a full hatch (not a quick repeat), the camera stays on the new animal, and its card stays up, this much longer (s). */
    revealLinger: 1,
    /**
     * Eggs waiting to hatch (the preset's `incubate`): their spots in the pen, `in` m in from the gate's side and `dz`
     * across from the pen's middle (off the way in); walking within `reach` of a ready one hatches it; the egg hops from
     * the arms to its spot in `hop` s. With every spot taken, an egg hatches at once.
     */
    incubator: {
        spots: [[3.5, 2.7], [3.5, -2.7], [3.5, 5.2], [3.5, -5.2], [6, 2.7], [6, -2.7], [6, 5.2], [6, -5.2]] as [number, number][],
        reach: 1.3, hop: 0.45,
    },
    lane: RUN_LANE,
    /**
     * Between biomes: a gap `depth` m wide, filled with lava, the next biome moved on past it (laneSpans), to jump over;
     * the gate stands at its near edge. A stone bridge `bridge` m wide along the right-hand wall for those who can't jump
     * (a colossal egg in their arms: no jump; a giant: 65%). Stepping in sends you home, as a lava pool. The made-up
     * players hop it.
     */
    gap: { depth: 1.4, bridge: 2.2 },
    /**
     * Nests per biome, at these shares of the way down it (deeper: better eggs), and sideways (m from the middle). The
     * first three are the original ones, in this order (the economy sim reads RUN.nests[level]); `more`: added with a
     * preset's extraNests (phase2b); `super`: the super egg's (a preset's superEgg). All off the lane's middle line (x 0,
     * the way through to the next biome): walking past doesn't pick an egg up (reach 1.7 m).
     */
    nests: [] as NestSpec[],
    /** Each biome's blocks and lava pools (BIOME_PLANS: filled in below). */
    layout: {} as Record<string, { blocks: LayoutBlock[]; lava: LavaPool[]; water: LavaPool[]; props: LaneProp[] }>,
    /** Shallow water (the lagoon's): walking in it, the player's speed times `slow`. */
    water: { slow: 0.78 },
    /** Luck added at each nest level (on top of the gear's), and for every nest of a biome none of whose animals the
     *  player has yet (the first eggs of a new biome: a welcome). The nest's colour shows its level. */
    levelBoost: [0, 0.4, 1, 0], newBiomeBoost: 0.6,
    levelColors: ['#c99a4e', '#d9e1ea', '#ffd23f', '#ff5ad1'],
    /** The steps to the top nest, across the lane (x from, x to, height), `depth` m long, centred on its nest's z. A
     *  jump is ~1.2 m high: each step is one jump up; walking off any edge comes down. */
    steps: [[0.8, 4, 0.75], [4, 7.2, 1.5], [7.2, 12.8, 2.25]] as [number, number, number][],
    stepDepth: 4,
    /** Under this height the guardians can catch the player (up on the steps: safe). */
    reachUp: 0.9,
    /** The meadow's guardian sleeps until this many eggs are home (the first ones are safe). */
    wakeAfter: 3,
    /** Close enough to grab (was 1.7: too many eggs taken by accident); a taken egg's nest fills again after this. */
    reach: 1.2, refill: 4,
    /** Carrying: the player's speed times this (a giant or colossal egg: both hands, slow). */
    carry: { normal: 0.92, heavy: 0.7 },
    /** Power to speed: 1 + scale × √(power / at), at most max (the jungle's 1200 power: 1.5×). */
    speed: { scale: 0.5, at: 1200, max: 2 },
    /** The treadmill: a step every `step` s (each one a training rep), the belt at `belt` m/s and this much faster each
     *  treadmill tier, the runner's legs too. */
    treadmill: { step: 0.5, belt: 3, perTier: 0.12 },
    /** The guardian of each biome (a species there), how much bigger than a colossal one, how fast it chases. */
    guardians: { meadow: 'cow', forest: 'deer', jungle: 'tiger', lagoon: 'sea-lion', desert: 'sand-lion', glacier: 'ice-bear', volcano: 'magma-mammoth' } as Record<string, string>,
    guardianScale: 1.35,
    chase: { meadow: 3.8, forest: 4.4, jungle: 5.2, lagoon: 5.7, desert: 6.2, glacier: 7, volcano: 7.6 } as Record<string, number>,
    patrolSpeed: 1.4,
    /** It sees the player this far off (further when they carry its egg), takes this long to react ("!"), gives up
     *  after chasing this long or when the player leaves its biome, then ignores them a moment. */
    sight: 7, sightCarrying: 10, react: 0.6, giveUp: 5.5, rest: 3,
    /** Touching: caught. */
    catchDistance: 1.1,
    /**
     * The bin (library3d City2 Trash_Can_03, assets/models/bin.glb): on the right of the screen from the start view (-x),
     * past the pen's front corner, against the front fence: well off the walk from the lane's mouth to the pen's gate.
     * Standing within `reach` with an egg: the button throws it away (pressed twice: THROW EGG, then SURE?, within
     * `confirm` s). The egg goes back in its nest, nothing paid. `height`: the can's height (m).
     */
    bin: { x: -7.5, z: 10.1, reach: 1.7, height: 1.25, confirm: 3 },
    /**
     * Guardian abilities in a chase (egg-plan 2C; a preset's guardianAbilities, EGGS_FX.guardianAbilities): telegraphed
     * on the ground (an arrow, a circle), committed before they go, so a sidestep beats them. The deer charges in a
     * straight line (its chase speed × `speed`); the tiger pounces onto the circle where the player stood. Used when the
     * player is `range` m away, not sooner than `first` s into a chase, then every `cooldown` s.
     */
    abilities: {
        forest: { kind: 'charge', windup: 0.7, go: 0.65, recover: 1.2, cooldown: 5, first: 1.2, speed: 1.6, range: [2.5, 6], radius: 0 },
        jungle: { kind: 'pounce', windup: 0.85, go: 0.45, recover: 1.4, cooldown: 6, first: 1.2, speed: 0, range: [2.5, 7], radius: 1.3 },
        // (phase4's biomes: the sea lion charges, the sand lion pounces, the ice bear and the magma mammoth charge.)
        lagoon: { kind: 'charge', windup: 0.75, go: 0.65, recover: 1.3, cooldown: 5.5, first: 1.2, speed: 1.55, range: [2.5, 6], radius: 0 },
        desert: { kind: 'pounce', windup: 0.8, go: 0.45, recover: 1.3, cooldown: 5.5, first: 1.2, speed: 0, range: [2.5, 7], radius: 1.4 },
        glacier: { kind: 'charge', windup: 0.7, go: 0.7, recover: 1.2, cooldown: 5, first: 1.2, speed: 1.6, range: [2.5, 6.5], radius: 0 },
        volcano: { kind: 'charge', windup: 0.75, go: 0.75, recover: 1.1, cooldown: 4.5, first: 1, speed: 1.6, range: [2.5, 7], radius: 0 },
    } as Record<string, GuardianAbility>,
};

/** A solid block in a biome's lane: a jump-course pillar, the tower's hop block, the tower; in the wide biomes (bigPlan)
 *  also a ridge (a long cliff splitting the lane, its top a walkway), a spire (a tall perch, often by a ridge) and an
 *  island (low sand, in the lagoon's water). All climbable: jumped onto (up to ~1.2 m) or grabbed (up to ~3.3 m). */
export interface LayoutBlock { x: number; share: number; w: number; d: number; h: number; kind: 'pillar' | 'hop' | 'tower' | 'ridge' | 'spire' | 'island' }
/** A tree or boulder standing in a wide biome's lane (bigPlan's groves): solid, gone round. `size`: a boulder's (m). */
export interface LaneProp { x: number; share: number; kind: 'tree' | 'rock'; size: number }
/** A small lava pool in a biome (stepping in: home, as caught). */
export interface LavaPool { x: number; share: number; w: number; d: number }
/**
 * A nest, at a `share` of the way down its biome (deeper: better eggs) and `x` m across from the middle. The first three
 * of a biome are levels 0, 1, 2 in order (the economy sim reads them); `intro`: the gentle first chase's (the meadow's);
 * `raised`: on top of the steps; `more`: added with a preset's extraNests (phase2b); `climb`: on top of the jump course
 * or the tower; `super`: the super egg's (a preset's superEgg). All off the middle line (x 0, the way through).
 */
export interface NestSpec { share: number; x: number; level: number; intro?: boolean; raised?: boolean; more?: boolean; super?: boolean; climb?: boolean }

/**
 * Each biome's own ground: each one longer than the last, and laid out differently, so a new biome is a new place.
 * `length` m; `side`: where its steps up to the top nest stand (+1 right, -1 left, from the hub looking down the lane);
 * its jump course (`course`: the first pillar's x and z, m from the biome's start) and its tower (x, z); `extra` m
 * taller climbing; the nests (the climb nests are added on the course's last pillar and the tower); its lava pools.
 */
export interface BiomePlan {
    length: number; side: 1 | -1; nests: NestSpec[]; blocks: LayoutBlock[]; lava: LavaPool[];
    /** The lane's width here (m; the first three RUN.lane's 30), and how far out the steps stand (m, towards their wall). */
    width: number; stepsShift: number;
    /** Shallow water (the lagoon's: walked through, slower: RUN.water), trees and boulders in the lane (bigPlan). */
    water: LavaPool[]; props: LaneProp[];
}

function biomePlan(p: {
    length: number; side: 1 | -1; extra: number; course: { x: number; z: number }; tower: { x: number; z: number };
    nests: NestSpec[]; lava: LavaPool[];
}): BiomePlan {
    const L = p.length, c = COURSE, step = 0.9 + p.extra / 3;
    const pillarZ = (i: number) => p.course.z + i * c.gap;
    const last = pillarZ(c.pillars - 1);
    const blocks: LayoutBlock[] = [
        ...Array.from({ length: c.pillars }, (_, i) => ({ x: p.course.x, share: pillarZ(i) / L, w: c.size, d: c.size, h: step * (i + 1), kind: 'pillar' as const })),
        { x: p.tower.x, share: (p.tower.z - c.hop.before) / L, w: c.hop.size, d: c.hop.size, h: c.hop.h, kind: 'hop' },
        { x: p.tower.x, share: p.tower.z / L, w: c.tower, d: c.tower, h: 3.4 + p.extra, kind: 'tower' },
    ];
    // (The climb nests go in after the first three and the others, before the super egg: the sim reads the first three.)
    const plain = p.nests.filter(n => !n.super), sup = p.nests.filter(n => n.super);
    const nests = [...plain,
    { share: last / L, x: p.course.x, level: 2, more: true, climb: true },
    { share: p.tower.z / L, x: p.tower.x, level: 2, more: true, climb: true },
    ...sup];
    return { length: L, side: p.side, nests, blocks, lava: p.lava, width: RUN_LANE.width, stepsShift: 0, water: [], props: [] };
}

/**
 * The wide biomes past the jungle (phase4): wider and longer, split into ways round by ridges (their tops walkways with
 * eggs), tall spires with an egg on top (eggs up high: the climbing is the point), groves of trees and boulders in the
 * lane, lava and (the lagoon's) shallow water. Everything in metres from the biome's start (z) and its middle (x); the
 * jump course and tower as biomePlan's. `groves`: rectangles filled with `count` trees (or boulders, `rocks`), each
 * kept clear of the nests, blocks, pools and steps (the same every time: seeded).
 */
function bigPlan(p: {
    length: number; width: number; side: 1 | -1; extra: number; course: { x: number; z: number }; tower: { x: number; z: number };
    nests: (Omit<NestSpec, 'share'> & { z: number })[];
    blocks: { x: number; z: number; w: number; d: number; h: number; kind: 'ridge' | 'spire' | 'island' }[];
    lava?: { x: number; z: number; w: number; d: number }[]; water?: { x: number; z: number; w: number; d: number }[];
    groves: { x0: number; x1: number; z0: number; z1: number; count: number; rocks?: boolean }[];
    trees?: { x: number; z: number }[];
    seed: number;
}): BiomePlan {
    const L = p.length, share = <T extends { z: number }>(o: T) => { const { z, ...rest } = o; return { ...rest, share: z / L }; };
    const base = biomePlan({
        length: L, side: p.side, extra: p.extra, course: p.course, tower: p.tower,
        nests: p.nests.map(share), lava: (p.lava ?? []).map(share)
    });
    const stepsShift = p.width / 2 - RUN_LANE.width / 2;
    const blocks = [...base.blocks, ...p.blocks.map(share)];
    const water = (p.water ?? []).map(share);
    // (The groves: trees and boulders where nothing else is.)
    const rnd = (() => { let a = p.seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
    const top = base.nests.find(n => n.raised)!, stepZ = top.share * L, half = RUN.stepDepth / 2;
    const steps = stepsFor(p.side, stepsShift);
    const rects = [
        ...blocks.map(b => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.share * L - b.d / 2, z1: b.share * L + b.d / 2, pad: 1.4 })),
        ...[...base.lava, ...water].map(w => ({ x0: w.x - w.w / 2, x1: w.x + w.w / 2, z0: w.share * L - w.d / 2, z1: w.share * L + w.d / 2, pad: 1.2 })),
        ...steps.map(([x0, x1]) => ({ x0, x1, z0: stepZ - half, z1: stepZ + half, pad: 1.4 })),
    ];
    const props: LaneProp[] = (p.trees ?? []).map(t => ({ x: t.x, share: t.z / L, kind: 'tree' as const, size: 1 }));
    const clear = (x: number, z: number, room: number) =>
        Math.abs(x) < p.width / 2 - 1 && z > 2.5 && z < L - 2
        && base.nests.every(n => Math.hypot(n.x - x, n.share * L - z) > 2.6 + room)
        && rects.every(r => x < r.x0 - r.pad - room || x > r.x1 + r.pad + room || z < r.z0 - r.pad - room || z > r.z1 + r.pad + room)
        && props.every(o => Math.hypot(o.x - x, o.share * L - z) > 1.9 + room + (o.kind === 'rock' ? o.size / 2 : 0));
    for (const g of p.groves) {
        for (let placed = 0, tries = 0; placed < g.count && tries < g.count * 40; tries++) {
            const x = g.x0 + rnd() * (g.x1 - g.x0), z = g.z0 + rnd() * (g.z1 - g.z0), size = g.rocks ? 1.2 + rnd() * 1.3 : 1;
            if (!clear(x, z, g.rocks ? size / 2 : 0)) continue;
            props.push({ x, share: z / L, kind: g.rocks ? 'rock' : 'tree', size });
            placed++;
        }
    }
    return { ...base, blocks, water, props, width: p.width, stepsShift };
}

export const BIOME_PLANS: Record<string, BiomePlan> = {
    // (The first: the jump course down the left, the tower right, the steps on the right at the far end.)
    meadow: biomePlan({
        length: 40, side: 1, extra: 0, course: { x: -12, z: 12 }, tower: { x: 5, z: 18.2 },
        nests: [
            { share: 0.18, x: -5.5, level: 0 },
            { share: 0.5, x: -8, level: 1, intro: true },
            { share: 0.8, x: 10, level: 2, raised: true },
            { share: 0.3, x: 9, level: 0, more: true },
            { share: 0.64, x: 9, level: 1, more: true },
            { share: 0.7, x: -11, level: 0, more: true },
            { share: 0.94, x: -11, level: 3, super: true },
        ],
        lava: [],
    }),
    // (Longer, the other way round: the steps and the top nest on the left, the jump course on the right and further in,
    // the tower on the left behind it.)
    forest: biomePlan({
        length: 48, side: -1, extra: 0.15, course: { x: 12, z: 18 }, tower: { x: -5, z: 27 },
        nests: [
            { share: 0.16, x: 6, level: 0 },
            { share: 0.46, x: 8.5, level: 1, intro: true },
            { share: 0.82, x: -10, level: 2, raised: true },
            { share: 0.3, x: -9, level: 0, more: true },
            { share: 0.66, x: -11.5, level: 1, more: true },
            { share: 0.72, x: 11, level: 0, more: true },
            { share: 0.94, x: 11, level: 3, super: true },
        ],
        lava: [{ x: 4, share: 0.9, w: 2.6, d: 1.8 }],
    }),
    // (Longest: the tower early on the right, the jump course deep in, left of the middle; the steps right at the far end.)
    jungle: biomePlan({
        length: 56, side: 1, extra: 0.3, course: { x: -6, z: 30 }, tower: { x: 11, z: 22 },
        nests: [
            { share: 0.14, x: 5, level: 0 },
            { share: 0.4, x: -10, level: 1, intro: true },
            { share: 0.85, x: 10, level: 2, raised: true },
            { share: 0.26, x: -6, level: 0, more: true },
            { share: 0.56, x: 7, level: 1, more: true },
            { share: 0.66, x: -12, level: 0, more: true },
            { share: 0.95, x: -11, level: 3, super: true },
        ],
        lava: [{ x: -3, share: 0.88, w: 2.6, d: 1.8 }, { x: 6, share: 0.93, w: 2.4, d: 1.6 }],
    }),
    // (phase4's biomes, past the jungle: wider and longer (bigPlan), each split its own way, eggs up high.)
    // (The lagoon: shallow water down the left with sand islands (an egg on each), a cliff on the right with a spire off
    // its end (an egg 5 m up), palms; the steps right at the far end.)
    lagoon: bigPlan({
        length: 64, width: 36, side: 1, extra: 0.3, course: { x: 3, z: 32 }, tower: { x: -9, z: 45 }, seed: 11,
        nests: [
            { z: 8, x: -5, level: 0 },
            { z: 20, x: 14, level: 1, intro: true },
            { z: 54, x: 13, level: 2, raised: true },
            { z: 11, x: 6, level: 0, more: true },
            { z: 22, x: 2, level: 0, more: true },
            { z: 19.6, x: -11.4, level: 1, more: true, climb: true },
            { z: 31, x: -6, level: 1, more: true, climb: true },
            { z: 25, x: 8.5, level: 1, more: true, climb: true },
            { z: 28.5, x: 12.2, level: 2, more: true, climb: true },
            { z: 51, x: -4, level: 2, more: true, climb: true },
            { z: 62, x: -13, level: 3, super: true },
        ],
        blocks: [
            { x: -12, z: 19, w: 4, d: 4, h: 0.6, kind: 'island' },
            { x: -6, z: 31, w: 3.5, d: 3.5, h: 0.6, kind: 'island' },
            { x: 8.5, z: 23, w: 5, d: 14, h: 2.6, kind: 'ridge' },
            { x: 12.2, z: 28.5, w: 2, d: 2, h: 5, kind: 'spire' },
            { x: -4, z: 52, w: 4, d: 10, h: 2.8, kind: 'ridge' },
        ],
        water: [{ x: -10, z: 26, w: 14, d: 24 }, { x: 9.5, z: 45.5, w: 9, d: 7 }, { x: -11.5, z: 55, w: 9, d: 10 }],
        trees: [{ x: -13.4, z: 17.6 }, { x: -7, z: 32.2 }],
        groves: [
            { x0: 11, x1: 17, z0: 3, z1: 13, count: 5 }, { x0: -17, x1: -12, z0: 39, z1: 49, count: 4 },
            { x0: 14.5, x1: 17, z0: 31, z1: 50, count: 4 }, { x0: -2, x1: 2, z0: 40, z1: 46, count: 2, rocks: true },
            { x0: -17, x1: -8, z0: 3, z1: 12, count: 3, rocks: true },
        ],
    }),
    // (The desert: three mesas from alternate walls, the way through zigzags between them; an egg on each mesa, a
    // sandstone spire off the middle one; cacti and boulders; lava at the far end.)
    desert: bigPlan({
        length: 72, width: 40, side: -1, extra: 0.35, course: { x: 12, z: 14 }, tower: { x: -12, z: 40 }, seed: 23,
        nests: [
            { z: 7, x: 6, level: 0 },
            { z: 25, x: -12, level: 1, intro: true },
            { z: 61.2, x: -15, level: 2, raised: true },
            { z: 44, x: 14, level: 0, more: true },
            { z: 32, x: -6, level: 1, more: true },
            { z: 15, x: -14, level: 1, more: true, climb: true },
            { z: 31, x: 10, level: 1, more: true, climb: true },
            { z: 38, x: 16, level: 2, more: true, climb: true },
            { z: 49, x: -12, level: 2, more: true, climb: true },
            { z: 56, x: 15, level: 0, more: true },
            { z: 70, x: 16, level: 3, super: true },
        ],
        blocks: [
            { x: -8.7, z: 16, w: 21.4, d: 8, h: 2.8, kind: 'ridge' },
            { x: 8.7, z: 32, w: 21.4, d: 8, h: 3, kind: 'ridge' },
            { x: 16, z: 38, w: 2, d: 2, h: 5.6, kind: 'spire' },
            { x: -8.7, z: 48, w: 21.4, d: 8, h: 2.8, kind: 'ridge' },
        ],
        lava: [{ x: 6, z: 64, w: 2.6, d: 1.8 }, { x: 12, z: 67.5, w: 2.4, d: 1.6 }, { x: -2, z: 68.5, w: 2.6, d: 1.8 }],
        groves: [
            { x0: 4, x1: 19, z0: 2, z1: 10, count: 5 }, { x0: -19, x1: -6, z0: 26, z1: 36, count: 4 },
            { x0: 4, x1: 19, z0: 50, z1: 60, count: 5 }, { x0: -19, x1: -5, z0: 3, z1: 10, count: 3, rocks: true },
            { x0: 4, x1: 18, z0: 21, z1: 26, count: 2, rocks: true }, { x0: -4, x1: 4, z0: 54, z1: 62, count: 2, rocks: true },
        ],
    }),
    // (The glacier: two long ice ridges make three ways down; an ice spire off each ridge (an egg ~5.5 m up), a frozen
    // pond on the left, snowy pines; lava at the far end.)
    glacier: bigPlan({
        length: 78, width: 44, side: 1, extra: 0.4, course: { x: -16, z: 46 }, tower: { x: 16, z: 24 }, seed: 37,
        nests: [
            { z: 8, x: -6, level: 0 },
            { z: 36, x: 14, level: 1, intro: true },
            { z: 65.5, x: 17, level: 2, raised: true },
            { z: 30, x: 2.5, level: 0, more: true },
            { z: 34, x: -16, level: 1, more: true },
            { z: 20, x: -7, level: 1, more: true, climb: true },
            { z: 30, x: 7, level: 1, more: true, climb: true },
            { z: 30, x: -10.6, level: 2, more: true, climb: true },
            { z: 45, x: 10.6, level: 2, more: true, climb: true },
            { z: 56, x: 16, level: 0, more: true },
            { z: 75, x: -17, level: 3, super: true },
        ],
        blocks: [
            { x: -7, z: 29, w: 4, d: 30, h: 2.9, kind: 'ridge' },
            { x: 7, z: 37, w: 4, d: 30, h: 2.9, kind: 'ridge' },
            { x: -10.6, z: 30, w: 2, d: 2, h: 5.4, kind: 'spire' },
            { x: 10.6, z: 45, w: 2, d: 2, h: 5.6, kind: 'spire' },
        ],
        water: [{ x: -16, z: 19, w: 8, d: 10 }],
        lava: [{ x: -4, z: 68, w: 2.6, d: 1.8 }, { x: 4, z: 71, w: 2.4, d: 1.6 }, { x: -10, z: 72, w: 2.4, d: 1.6 }],
        groves: [
            { x0: 11, x1: 21, z0: 3, z1: 14, count: 6 }, { x0: -21, x1: -12, z0: 56, z1: 70, count: 5 },
            { x0: 11, x1: 21, z0: 48, z1: 60, count: 3 }, { x0: -3.5, x1: 3.5, z0: 40, z1: 58, count: 3, rocks: true },
            { x0: -21, x1: -12, z0: 3, z1: 12, count: 3, rocks: true }, { x0: 11, x1: 21, z0: 28, z1: 40, count: 2 },
        ],
    }),
    // (The volcano, longest and widest: rivers of lava across half the lane to jump, a plateau in the middle with an
    // obsidian spire on it (an egg 5 m up), an obsidian ridge on the right with its own spire; burnt trees, ash boulders.)
    volcano: bigPlan({
        length: 84, width: 48, side: -1, extra: 0.45, course: { x: 16, z: 10 }, tower: { x: -16, z: 34 }, seed: 53,
        nests: [
            { z: 7, x: 6, level: 0 },
            { z: 14, x: -12, level: 1, intro: true },
            { z: 72.2, x: -19, level: 2, raised: true },
            { z: 30, x: 12, level: 0, more: true },
            { z: 46, x: -14, level: 1, more: true },
            { z: 34, x: -3, level: 1, more: true, climb: true },
            { z: 42, x: 3, level: 2, more: true, climb: true },
            { z: 63, x: 16, level: 2, more: true, climb: true },
            { z: 63, x: 8.4, level: 2, more: true, climb: true },
            { z: 44, x: 20, level: 0, more: true },
            { z: 82, x: 20, level: 3, super: true },
        ],
        blocks: [
            { x: 0, z: 38, w: 12, d: 16, h: 2.4, kind: 'ridge' },
            { x: 3, z: 42, w: 2, d: 2, h: 5.2, kind: 'spire' },
            { x: 16, z: 63, w: 12, d: 6, h: 3, kind: 'ridge' },
            { x: 8.4, z: 63, w: 2, d: 2, h: 5.8, kind: 'spire' },
        ],
        lava: [
            { x: -16, z: 22, w: 15.5, d: 2.2 }, { x: 15.5, z: 52, w: 15, d: 2.2 },
            { x: 0, z: 76, w: 12, d: 2 }, { x: 6, z: 80, w: 2.4, d: 1.6 }, { x: -8, z: 80.5, w: 2.6, d: 1.8 },
        ],
        groves: [
            { x0: -23, x1: -9, z0: 2, z1: 11, count: 5 }, { x0: 8, x1: 23, z0: 24, z1: 40, count: 5 },
            { x0: -23, x1: -9, z0: 50, z1: 66, count: 5 }, { x0: -6, x1: 6, z0: 52, z1: 70, count: 3, rocks: true },
            { x0: 3, x1: 12, z0: 2, z1: 20, count: 3, rocks: true }, { x0: -23, x1: -8, z0: 25, z1: 31, count: 2, rocks: true },
        ],
    }),
};
RUN.nests = BIOME_PLANS.meadow.nests;
for (const [id, plan] of Object.entries(BIOME_PLANS)) RUN.layout[id] = { blocks: plan.blocks, lava: plan.lava, water: plan.water, props: plan.props };

/** A biome's plan (an unknown one: the meadow's). */
export const planFor = (biome: string): BiomePlan => BIOME_PLANS[biome] ?? BIOME_PLANS.meadow;
/** The steps up to a biome's top nest, on its side (`shift` m further out: a wide biome's), [x from, x to, height]. */
export function stepsFor(side: 1 | -1, shift = 0): [number, number, number][] {
    return RUN.steps.map(([x0, x1, h]) => (side > 0 ? [x0 + shift, x1 + shift, h] : [-x1 - shift, -x0 - shift, h]) as [number, number, number]);
}
/** Where each biome of `ids` starts down Egg Run's lane and how long it is (each its plan's length, a lava gap between). */
export function laneSpans(ids: readonly string[]): { id: string; start: number; length: number }[] {
    let z = RUN.lane.start;
    // (A lava gap, RUN.gap, between one biome and the next.)
    return ids.map(id => { const length = planFor(id).length; const span = { id, start: z, length }; z += length + RUN.gap.depth; return span; });
}

/** One guardian ability (RUN.abilities). */
export interface GuardianAbility {
    kind: 'charge' | 'pounce';
    windup: number; go: number; recover: number; cooldown: number; first: number;
    /** Charge: times the chase speed. */
    speed: number;
    range: [number, number];
    /** Pounce: catches within this of the landing point. */
    radius: number;
}
/** Egg Run: the player's speed, times the controller's, from their power. */
export const runSpeed = (power: number) => Math.min(RUN.speed.max, 1 + RUN.speed.scale * Math.sqrt(Math.max(0, power) / RUN.speed.at));

/**
 * The shop's Shoes tab: the wardrobe's designer shoes (the character package's), in its order, each at its price (coins,
 * the sanctuary's; the first is the preset's), dearer down the list. Each pair owned: `speed` faster, for good.
 */
export const SHOES = {
    prices: [300, 600, 1200, 2500, 5000, 10000, 20000, 40000, 80000],
    speed: 0.03,
};

/**
 * The shop's Hats tab: the wardrobe's hats (the block pack's models), for coins, just for the look. `first`: these come
 * first, the rest in the pack's order, `last` at the end (the crown, the dearest); `prices` in that order (past its end:
 * the last price doubled each).
 */
export const HATS = {
    first: ['Cashier_Hat', 'Green_Hat', 'Chef_Hat', 'Hard_Hat'],
    last: ['Viking_Hat', 'Warrior_Hat', 'Crown'],
    prices: [250, 400, 600, 900, 1300, 1800, 2500, 3500, 5000, 7000, 10000, 14000, 20000, 30000, 45000, 70000, 100000, 200000, 500000],
};

/**
 * The wing stands at the back of the hub, where the shoe stands were (game/WingShop.ts, the look of the character
 * package's StandShop): `rows` (z) of stands `gap` apart from `x`, `perRow` a row; the sign behind them. A pair of wings
 * each (assets/models/wings, tools/bake-wings.mjs), for coins, dearer down the rows. Wearing a pair: `jumps` jumps in
 * all before landing (2: a double jump; the controller's maxJumps), each in the air `lift` × a jump's (its
 * airJumpScale). Better wings: more jumps, higher. Kept through rebirth.
 */
export const WINGS = {
    rows: [-13, -17.5], x: -1, gap: 3.5, perRow: 5,
    sign: { x: 6, z: -20.5, y: 6.2 },
    designs: [
        { id: 'angel', label: 'Angel Wings', price: 1000, jumps: 2, lift: 0.8, rarity: 'common' },
        { id: 'leaf', label: 'Leaf Wings', price: 3000, jumps: 2, lift: 0.9, rarity: 'common' },
        { id: 'fairy', label: 'Fairy Wings', price: 8000, jumps: 3, lift: 0.85, rarity: 'rare' },
        { id: 'ice', label: 'Ice Wings', price: 20000, jumps: 3, lift: 0.95, rarity: 'rare' },
        { id: 'fire', label: 'Fire Wings', price: 50000, jumps: 4, lift: 0.9, rarity: 'epic' },
        { id: 'bat', label: 'Bat Wings', price: 120000, jumps: 4, lift: 1, rarity: 'epic' },
        { id: 'gold', label: 'Gold Wings', price: 300000, jumps: 5, lift: 1, rarity: 'legendary' },
        { id: 'rainbow', label: 'Rainbow Wings', price: 800000, jumps: 5, lift: 1.1, rarity: 'legendary' },
    ] as { id: string; label: string; price: number; jumps: number; lift: number; rarity: 'common' | 'rare' | 'epic' | 'legendary' }[],
    /** On the back (m, × the character's height ÷ 1.8): each wing's size, its root's distance from the middle, how far
     *  behind the body's middle and how far up from the shoulders (below: -); the tips' sweep back (rad, from flat across)
     *  and the flap on a double jump (s; rad, the tips beat forward). */
    size: 0.85, root: 0.08, back: 0.22, up: -0.3, spread: 0.45, flap: { seconds: 0.35, angle: 0.9 },
    /** The idle flutter (rad, per s). */
    flutter: { angle: 0.08, speed: 3 },
};

/**
 * Egg Run's rivals (a preset with `rivals`): four made-up players who stay the whole visit, each with a pen of their own
 * in a row along the hub's back-left (their names over the gates), filling it with big animals from their egg trips.
 * Each has a speed score as the player has (power): it grows with every egg home and on the treadmill, and they run
 * faster with it (runSpeed, as the player). The scoreboard ranks everyone by it; the top rivals wear an aura.
 */
export const RIVALS = {
    /** The bigger hub with the rivals: the pens down both sides, the shop, treadmill and wing stands in the middle (`aisle`, x),
     *  the giant scoreboard at the back. The front (the lane's fence) stays. */
    bounds: { left: -28, right: 30, back: -56, front: 11.2 },
    aisle: 1,
    /** The rivals' pens, each the size and look of the player's (HUB.pens): their middles [x, z] and the gate's side
     *  (+1: on +x, like the player's; -1: on -x), facing the aisle. Two behind the player's pen, two behind the shop. */
    pens: [[-12, -20.5, 1], [-12, -40.5, 1], [14, -20.5, -1], [14, -40.5, -1]] as [number, number, 1 | -1][],
    /** The wing stands: the open field beside the shop and the treadmill (screen left from the start, +x), 4 a row,
     *  in front of the rivals' pens on that side; their sign behind them. */
    wings: { rows: [-6, -1.5, 3], x: 14.5, gap: 3.5, perRow: 4, sign: { x: 19.75, z: -9, y: 6.2 } },
    /** The giant scoreboard: its middle across (x) and back (z), size, and how high its bottom edge is (m). */
    board: { x: 1, z: -52, width: 14, height: 9, bottom: 2.5 },
    /** Each rival's skill (pens left to right): their speed starts at the player's × skill (+ `startPower`), and they earn
     *  `perEgg` × skill for an egg home, `training` × skill a second on the treadmill. Caught `caught` ÷ skill of trips. */
    skills: [0.7, 1, 1.35, 1.8],
    startPower: 15,
    perEgg: 6,
    training: 1.2,
    caught: 0.4,
    /** Their run: the player's base 4.5 m/s × runSpeed(their speed) × `pace`. */
    pace: 0.75,
    /** Big animals only: colossal at `colossal` × skill odds, else giant. Each pen shows `max` (`touchMax` on phones; the
     *  biggest kept) and starts with `start` × skill (rounded). An egg home hatches there after `hatch` s. */
    animals: { colossal: 0.2, max: 6, touchMax: 3, start: 2, hatch: 4 },
    /** Auras by rank among everyone, the player too (1st, 2nd, 3rd): only rivals wear them. */
    auras: ['#ffd23f', '#c77dff', '#5ad1ff'],
};

/** Ads: only at natural breaks (a biome opening), never in the tutorial, a throw or a reveal. */
export const ADS = { breakOnUnlock: true };

/** The world's bend (game/world/Bend.ts): metres of drop per metre² from the focus; EGGS_FX.worldBend off: flat. */
export const BEND = { strength: 0.0016 };

/** Effects, each with a switch in the dev panel. */
export const EGGS_FX = {
    worldBend: true,
    sky: true,
    cameraFollow: true,
    eggSparkle: true,
    hatchBurst: true,
    coinPops: true,
    animalWander: true,
    rainbowCycle: true,
    /** The player's pets following them. */
    pets: true,
    /** The made-up other players and their pets. */
    fakePlayers: true,
    /** Eggs' dark outline (they stand out from the grass). New eggs only. */
    eggOutline: true,
    /** Egg Run: the guardians' red outline (they're the bad ones). */
    guardianOutline: true,
    /** Egg Run: the "!" and "Zzz" over the guardians. */
    guardianMarks: true,
    /** Egg Run: the screen flash when caught. */
    caughtFlash: true,
    /** Egg Run: the label over the nearest egg (rarity, look, size, income, carry speed), in a preset with labels. */
    eggLabels: true,
    /** Egg Run: the deer's charge and the tiger's pounce, in a preset with them (off: they just chase). */
    guardianAbilities: true,
    /** Egg Run: the super egg's beam of light (seen from the hub) and its sparkles. */
    superBeam: true,
    /** A new animal's rarity, name and coins a second, floating up over it after its hatch. */
    hatchTag: true,
    /** The top rivals' auras (RIVALS.auras). */
    rivalAuras: true,
    /** The aura (the character package's) the player wears. */
    playerAura: true,
    /** The wings the player wears (off: not drawn; the double jump stays). */
    playerWings: true,
    /** The worn wings' flutter and their flap on a double jump. */
    wingFlap: true,
    /** The rim of light round rarer animals (ANIMALS.rim). */
    rarityGlow: true,
};

/**
 * Egg Run's auras: the character package's own (its wardrobe's aura items, AURA_STYLES: trails, sparkles, embers,
 * confetti...), sold in the shop's Auras tab for coins, each a little speed when worn (× (1 + speed)), dearer and faster
 * down the list. Bought through the wardrobe (owned and worn there, kept through rebirth). In the shop's order.
 */
export const AURA_SHOP: { id: AuraId; speed: number; price: number; rarity: Rarity }[] = [
    { id: 'sunset-trail', speed: 0.03, price: 500, rarity: 'common' },
    { id: 'ocean-trail', speed: 0.05, price: 1500, rarity: 'uncommon' },
    { id: 'sparkles', speed: 0.07, price: 5000, rarity: 'uncommon' },
    { id: 'embers', speed: 0.1, price: 15000, rarity: 'rare' },
    { id: 'candy-trail', speed: 0.13, price: 40000, rarity: 'rare' },
    { id: 'aurora-trail', speed: 0.16, price: 100000, rarity: 'epic' },
    { id: 'confetti', speed: 0.2, price: 250000, rarity: 'epic' },
    { id: 'galaxy', speed: 0.25, price: 600000, rarity: 'legendary' },
    { id: 'rainbow-trail', speed: 0.3, price: 1500000, rarity: 'mythical' },
];

/** The speed the worn aura gives (× this). */
export function auraSpeed(aura: string | undefined): number {
    return 1 + (AURA_SHOP.find(a => a.id === aura)?.speed ?? 0);
}

/**
 * The treats, one per treat tier (BALANCE.gearCosts): the pizza game's food models, merged into assets/models/foods.glb
 * by tools/build-assets.mjs (its TREATS list: keep the two in step). Thrown, shown on the stand, on the THROW button.
 */
export const TREATS = [
    { id: 'carrot', name: 'CARROT' }, { id: 'apple', name: 'APPLE' }, { id: 'corn', name: 'CORN' },
    { id: 'broccoli', name: 'BROCCOLI' }, { id: 'banana', name: 'BANANA' }, { id: 'strawberry', name: 'STRAWBERRY' },
    { id: 'pineapple', name: 'PINEAPPLE' }, { id: 'watermelon', name: 'WATERMELON' }, { id: 'cake', name: 'CAKE' },
    { id: 'cake-birthday', name: 'PARTY CAKE' },
];
export const treatFor = (tier: number) => TREATS[Math.max(0, Math.min(TREATS.length - 1, tier - 1))];
