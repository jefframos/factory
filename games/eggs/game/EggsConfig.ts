// EggsConfig.ts: the game's tunable numbers, in one place (the economy's are in simulator/config/balance.ts).
// Every EGGS_FX key shows as an on/off switch in the dev panel (?dev).

import type { HudLandscape } from '../../character/game/PlayHud';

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
    /** The stand faces the pad (-x); you shop standing `front` m in front of it, within `reach`. */
    shop: { x: 10.5, z: 2.5, front: 1.3, reach: 1.3 },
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
};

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

/** Each biome's climbing (m from the biome's start, x across): the jump course's pillars (one a jump higher than the
 *  last, 1 m apart) and the tower with its hop block in front of it. Its two climb nests sit on the tops. */
const COURSE = { x: -12, size: 1.6, z: [12, 14.6, 17.2, 19.8], tower: { x: 5, size: 2, z: 18.2 }, hop: { size: 1.4, z: 16, h: 1 } };

export const RUN = {
    /** After a full hatch (not a quick repeat), the camera stays on the new animal, and its card stays up, this much longer (s). */
    revealLinger: 1,
    lane: RUN_LANE,
    /**
     * Nests per biome, at these shares of the way down it (deeper: better eggs), and sideways (m from the middle). The
     * first three are the original ones, in this order (the economy sim reads RUN.nests[level]); `more`: added with a
     * preset's extraNests (phase2b); `super`: the super egg's (a preset's superEgg). All off the lane's middle line (x 0,
     * the way through to the next biome): walking past doesn't pick an egg up (reach 1.7 m).
     */
    nests: [
        /** By the biome's start, on the grass: the plain one. */
        { share: 0.18, x: -5.5, level: 0 },
        /** Halfway, off to the side: better; the gentle first chase's (the meadow's). */
        { share: 0.5, x: -8, level: 1, intro: true },
        /** At the far end, on top of the steps (jump up): the best, and the guardian can't reach up there. */
        { share: 0.8, x: 10, level: 2, raised: true },
        { share: 0.3, x: 9, level: 0, more: true },
        { share: 0.64, x: 9, level: 1, more: true },
        { share: 0.7, x: -11, level: 0, more: true },
        /** On top of the biome's jump course (RUN.layout: stone pillars, each a jump higher) and of its stone tower (hop
         *  onto the block beside it, jump, grab the edge, pull up). A top nest's luck; seen from the hub. */
        { share: COURSE.z[COURSE.z.length - 1] / RUN_LANE.length, x: COURSE.x, level: 2, more: true, climb: true },
        { share: COURSE.tower.z / RUN_LANE.length, x: COURSE.tower.x, level: 2, more: true, climb: true },
        /** The very end, on the ground, beside the guardian's bed: the super egg (huge, glowing, a beam over it). Well off
         *  the straight way on to the next biome's first nest (x -3.5): not picked up by walking past. */
        { share: 0.94, x: -11, level: 3, super: true },
    ] as { share: number; x: number; level: number; intro?: boolean; raised?: boolean; more?: boolean; super?: boolean; climb?: boolean }[],
    /**
     * Each biome's layout in the lane (a preset's extraNests: phase2b), in the biome's own terms: `x` across (m from the
     * middle), `share` of the way down it (the middle of the thing), `w` wide (x), `d` deep (z), `h` tall. Always a way
     * round on foot (a heavy egg can't jump): nothing spans the lane.
     * - `blocks`: stone, solid, their top edges grabbable (jump, hang, pull up: the lava game's climbing). The jump course
     *   (pillars a jump apart, each up to 0.95 m higher: a jump reaches 1.22 m) and the tower with its hop block (too
     *   tall to jump onto: from the block, jump and grab its edge). A climb nest (RUN.nests) on each top.
     * - `lava`: small pools of the lava game's lava near the biome's far end, a stone rim (lava is mostly for a later
     *   Inferno biome). Stepping in: back to the start, as caught (the egg back in its nest). Narrow enough to jump.
     */
    layout: {
        meadow: { blocks: climbCourse(0), lava: [] },
        forest: { blocks: climbCourse(0.15), lava: [{ x: -4, share: 0.9, w: 2.6, d: 1.8 }] },
        jungle: { blocks: climbCourse(0.3), lava: [{ x: -4, share: 0.9, w: 2.6, d: 1.8 }, { x: 6, share: 0.935, w: 2.4, d: 1.6 }] },
    } as Record<string, { blocks: LayoutBlock[]; lava: { x: number; share: number; w: number; d: number }[] }>,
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
    guardians: { meadow: 'cow', forest: 'deer', jungle: 'tiger' } as Record<string, string>,
    guardianScale: 1.35,
    chase: { meadow: 3.8, forest: 4.4, jungle: 5.2 } as Record<string, number>,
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
    } as Record<string, GuardianAbility>,
};

/** A solid stone block in a biome's lane (RUN.layout). */
export interface LayoutBlock { x: number; share: number; w: number; d: number; h: number }

/**
 * A biome's climbing, `extra` m taller each biome: the jump course down the left side (four pillars, 1 m apart, each a
 * jump higher than the last), and on the right the tower with the hop block in front of it.
 */
function climbCourse(extra: number): LayoutBlock[] {
    const step = 0.9 + extra / 3, L = RUN_LANE.length, c = COURSE;
    return [
        ...c.z.map((z, i) => ({ x: c.x, share: z / L, w: c.size, d: c.size, h: step * (i + 1) })),
        { x: c.tower.x, share: c.hop.z / L, w: c.hop.size, d: c.hop.size, h: c.hop.h },
        { x: c.tower.x, share: c.tower.z / L, w: c.tower.size, d: c.tower.size, h: 3.4 + extra },
    ];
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
 * The shoe stands at the back of the hub (the character package's StandShop, as lava's): `rows` (z) of stands `gap`
 * apart from `x`; each pair of the wardrobe's designer shoes at its price (coins, the sanctuary's), dearer down the row;
 * the last stand of the back row cycles the rest for an ad. Each pair owned: `speed` faster, for good.
 */
export const SHOES = {
    rows: [-13, -17.5], x: -1, gap: 3.5, perRow: 5,
    prices: [300, 600, 1200, 2500, 5000, 10000, 20000, 40000, 80000],
    speed: 0.03,
    sign: { x: 6, z: -20.5, y: 6.2 },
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
};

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
