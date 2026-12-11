// LevelTypes.ts: a scene level's data (levels/*.json), what the level editor (web/, `npm run editor` with
// GAME=character) writes and the game builds (LevelBuilder.ts). Plain data: no THREE, so the editor can share it.
//
// Directions are quarter turns (`turns`): 0 faces +Z, 1 +X, 2 -Z, 3 -X. Heights are metres up from the ground (y 0).

/** A box: its middle (x, z), `w` across x, `d` along z, `h` tall from `base`. `ledge`: its top edges can be grabbed
 * (default true; a yellow lip shows them when it's tall enough). */
/** `round`: its edges rounded that much (m: a toy block, lava's look; no lip round its top). */
/** An edge of a block's top (as the road grid's: n -Z, e +X, s +Z, w -X). */
export type WarningSide = 'n' | 'e' | 's' | 'w';
export interface LevelBlock { x: number; z: number; w: number; d: number; h: number; base?: number; color: string; ledge?: boolean; round?: number;
    /** Hazard stripes across this edge of its top (level/WarningStripe.ts), `warningDepth` m deep (default 1.2). */
    warning?: WarningSide; warningDepth?: number }

/** A model placed about (a city's building, a street light; level/PropFit.ts): `model` its path under the game's models
 * folder (games/<game>/assets/models), turned `rotationY` radians, `height` m tall (else `scale` times as modelled), its
 * bottom on `y`. Its collider: its bounds (unset), none (`null`), or a box `halfX` x `halfZ` round (x, z). */
export interface LevelProp { model: string; x: number; z: number; y?: number; rotationY?: number; scale?: number; height?: number;
    collider?: { halfX: number; halfZ: number } | null }

/** Stairs: from (x, z) (the first step's front edge, middle) `count` steps the way `turns` faces, each `rise` up and
 * `run` long, `width` wide, from `base`. */
export interface LevelStairs { x: number; z: number; turns: number; count: number; width: number; rise: number; run: number; color: string; base?: number }

/** A floating sign (its text on a dark plate), turned `rotation` radians round y. */
export interface LevelSign { text: string; x: number; y: number; z: number; rotation?: number }

/** A ladder on the +Z face of the block whose face is at `z`, rising to `top`. */
export interface LevelLadder { x: number; z: number; top: number }

/** A moving platform: a box (`w` x `h` x `d`) round (x, y, z): swinging `swingX` along x (`speedX`), bobbing `liftY`
 * up (`speedY`). */
export interface LevelMover { x: number; y: number; z: number; w: number; h: number; d: number; color: string;
    swingX: number; speedX: number; liftY: number; speedY: number }

/** Where the scene's own things go (the gym's: the player's start, the weapons, eggs, crates, targets, NPCs...; the
 * showcase's (game/GymShowcase): a wing stand (`wings`), a `treadmill` (its belt along z, the runner facing +z) and a
 * `fly-pad`). A climbing game's: a `checkpoint` (a gate across the way, facing `turns`: passed, it's where you're put
 * back) and the `finish`. */
export type MarkerKind = 'spawn' | 'weapons' | 'eggs' | 'giant-egg' | 'crate' | 'target' | 'npc' | 'hat-shop' | 'pickup'
    | 'wings' | 'treadmill' | 'fly-pad' | 'vehicle' | 'checkpoint' | 'finish';
export const MARKER_KINDS: readonly MarkerKind[] = ['spawn', 'weapons', 'eggs', 'giant-egg', 'crate', 'target', 'npc', 'hat-shop', 'pickup',
    'wings', 'treadmill', 'fly-pad', 'vehicle', 'checkpoint', 'finish'];
/** A spot the game puts something on. `model`: a pickup's (the economy pack's: economy/EconomyModelList.ts; default
 * coin), a vehicle's id (vehicles/vehicles.json; default the first); `size` its size (m; default the pack's for it). */
export interface LevelMarker { kind: MarkerKind; x: number; y: number; z: number; color?: string; model?: string; size?: number;
    /** The way it faces, quarter turns (the spawn: the player's start; default +z). */
    turns?: number }

/**
 * A track: rooms and corridors in a chain, each one's way in the one before's way out (so doorways always line up).
 * A piece's own frame: z 0 at its way in (the doorway's middle at x 0), z `length` its far end; its floor at the
 * frame's height. Its way out: through the far end (`end`), or the wall on the left (+x: walking in, the player's
 * left) or the right (-x), `offset` along that wall (end: across x from the room's middle; sides: along z), `rise` up
 * from its floor: stairs inside climb to it, and the next piece's floor is there.
 */
/** A way out: through which wall, where along it (the end wall: across, from the piece's middle, + left; a side wall:
 * along, from the way in), and how far up its doorway is (stairs climb to it). */
export interface TrackExit { side: 'end' | 'left' | 'right' | 'none'; offset: number; rise: number }

export interface TrackPiece {
    id: string;
    kind: 'room' | 'corridor';
    width: number;
    length: number;
    /** Where the way in is across the near wall (from the room's middle; + is toward the left wall). */
    entry: number;
    /** Its way out (way out 1). */
    exit: TrackExit;
    /** More ways out (2, 3...): where the track branches. */
    branches?: TrackExit[];
    /** What it leads on from: an earlier piece (its id) and which way out (0: its first). Default: the piece before it in
     * the list, by its first way out. */
    from?: { piece: string; exit: number };
    /** A corridor that reaches on to the first piece ahead (earlier in the list) and opens into it: its length and the
     * rise to that piece's floor are worked out (where a branch meets the track again). */
    fit?: boolean;
    /** Walls' height over its floor (default the track's). */
    height?: number;
    /** No floor (a pit: the game puts its own, lava...). */
    noFloor?: boolean;
    ceiling?: boolean;
    floorColor?: string;
    wallColor?: string;
}

export interface LevelTrack {
    /** The first piece's way in (its doorway's middle) and which way it faces. */
    start: { x: number; y: number; z: number; turns: number };
    wall: { height: number; thickness: number; color: string };
    floorColor: string;
    stairColor: string;
    door: { width: number; height: number };
    pieces: TrackPiece[];
}

/** A pool on the ground: its middle (x, z), `w` across x, `d` along z (its look: game/SurfacePool). Water slows whoever
 * wades in it; lava, poison and shark water (deep, sharks' fins cutting about it: game/SharkPool) kill, then put them
 * back where they last stood safely (game/SafeSpot). */
export type PoolKind = 'water' | 'lava' | 'poison' | 'shark';
export const POOL_KINDS: readonly PoolKind[] = ['water', 'lava', 'poison', 'shark'];
/** The pools that kill. */
export const DEADLY_POOLS: readonly PoolKind[] = ['lava', 'poison', 'shark'];
export interface LevelPool { x: number; z: number; w: number; d: number; kind: PoolKind }

/** A trap (core/three/traps; game/GymTraps builds them, level/TrapShapes has their posts): a swinging `axe` on a
 * gantry, a `stomper`, an `arrows` trap shooting across, a `spinner`'s sweeping bars, a `trampoline`. `turns`: the way
 * you run past it (the axe swings and the arrows fly across that). A hit: the ragdoll, then back a few steps before it
 * (the boulder course's: traps need a `course`). */
export type TrapKind = 'axe' | 'stomper' | 'arrows' | 'spinner' | 'trampoline';
export interface LevelTrap { kind: TrapKind; x: number; z: number; turns?: number;
    /** What it stands on (m up; a trampoline on a platform). Default the ground. */
    base?: number;
    /** A trampoline's launch (m/s up; default the trampoline's own, 10; held jump: x1.25). */
    bounce?: number }
/** A speed bump (level/BumpShape builds it): a rounded hump `w` across, `length` along the way over it (toward
 * `turns`), `height` high in its middle; (`x`, `z`) its middle, `base` its floor. Walked and driven on (a bike pops
 * over it, and at speed off it). */
export interface LevelBump { x: number; z: number; w: number; length: number; height: number; turns?: number; base?: number; color?: string }

/** A ramp (level/RampShape builds it): `w` wide, rising `height` over `length` toward `turns` (quarter turns: 0 toward
 * +z), then flat for `top` (0: a kicker, its back a wall). (`x`, `z`) the middle of its footprint; `base` its floor. */
export interface LevelRamp { x: number; z: number; w: number; length: number; height: number; top?: number; turns?: number; base?: number; color?: string;
    /** false: no back wall (a ramp that runs on into a deck as high as it: the bike rides straight on, no edge to catch). */
    back?: boolean }

/** A loop (level/LoopShape): its way in on the ground at (`x`, `z`) toward `turns`, round a circle `radius` across
 * (its middle that high), out `shift` beside the way in (+: the rider's right). `w` wide. Vehicles ride it (fast enough). */
export interface LevelLoop { x: number; z: number; radius: number; w: number; turns?: number; shift?: number; base?: number; color?: string;
    /** Its way in's built-in boost pad's speed (m/s; 0: none; unset: enough to get round: LoopShape.loopPad). */
    boost?: number }

/** A grind rail (level/RailShape builds its path; game/RailGrind rides it): a pipe through `points` (its middle line;
 * y its height), rounded between them, `radius` thick, on posts down to the ground (`posts` false: none, floating) about
 * every `postSpacing` m. Jumped onto from the air, on foot or on a vehicle that grinds (VehicleDef.grind). */
export interface LevelRail { points: { x: number; y: number; z: number }[]; radius?: number; color?: string; posts?: boolean; postSpacing?: number }

/** A terrain (level/TerrainShape builds it): hills and mountains `w` x `d` round (`x`, `z`), up to `height` m, its
 * features about `scale` m across (`seed`: which hills), roughened by `detail`, falling to the ground over its last
 * `edge` m, never steeper than `maxSlope` degrees; `cell` m between its points. Walked and driven on. Colours: `color`
 * its grass, `rock` where steep, `peak` up high. */
export interface LevelTerrain { x: number; z: number; w: number; d: number; height?: number; scale?: number; detail?: number;
    edge?: number; maxSlope?: number; cell?: number; seed?: number; color?: string; rock?: string; peak?: string }

/** A boost pad (level/LoopShape): `w` x `length` centred at (`x`, `z`), pointing toward `turns`; a vehicle over it the way
 * it points is pushed to `speed` m/s. */
/** `base`: the height it lies at (a deck's top; unset: the ground, 0): only ridden over there does it push. */
export interface LevelBoost { x: number; z: number; w: number; length: number; turns?: number; speed?: number; base?: number }

/** A grass patch (game/GymGrass: Mow's grass): `w` x `d` centred at (`x`, `z`), `cell`-sized clumps `height` tall; a
 * mower's blade cuts it (mowed stripes), and it grows back a moment after it's all cut. */
export interface LevelGrass { x: number; z: number; w: number; d: number; cell?: number; height?: number; color?: string; cutColor?: string }

/** A point on the boulder course's path (m). */
export interface CoursePoint { x: number; y: number; z: number }
/**
 * The boulder course (level/CourseShape works out its pieces, game/BoulderCourse builds it): a ramp `width` across
 * along a smooth curve through `path`, foot (where you start: just before the first point) to top (the last). At the
 * top: the summit platform (`summit`: across and along, m) with the trophy and the return portal; the boulders come
 * from the arch over the top, one every `interval` s, at most `max` rolling.
 */
export interface LevelCourse {
    path: CoursePoint[];
    width: number;
    summit?: { w: number; d: number };
    boulders?: { interval: number; max: number };
}

/** Road cells on a grid of `tile`-sized squares (core/roads/RoadGrid: each cell's piece comes from its neighbours). */
export interface LevelRoads { tile: number; cells: ([number, number] | [number, number, number])[] }

/** The game's own set pieces a level switches on (none by default). */
export interface LevelFeatures {
    /** Old levels: the gym's fixed boulder course (now the level's `course`: loading turns this into it). */
    boulders?: boolean;
    /** Old levels: the gym's trap lane before traps were the level's own (`traps`); now unused. */
    traps?: boolean;
}

export interface SceneLevel {
    version: 1;
    name: string;
    features?: LevelFeatures;
    /** A square `size` across, its middle at (`x`, `z`) (default 0, 0). */
    ground: { size: number; color: string; grid: boolean; x?: number; z?: number };
    blocks: LevelBlock[];
    stairs: LevelStairs[];
    signs: LevelSign[];
    ladders: LevelLadder[];
    movers: LevelMover[];
    /** Water and lava (none: an older level). */
    pools?: LevelPool[];
    /** Traps and party pieces (none: an older level). */
    traps?: LevelTrap[];
    /** Ramps and jumps (none: an older level). */
    ramps?: LevelRamp[];
    /** Speed bumps (none: an older level). */
    bumps?: LevelBump[];
    /** Loops (none: an older level). */
    loops?: LevelLoop[];
    terrains?: LevelTerrain[];
    rails?: LevelRail[];
    /** Boost pads for vehicles (none: an older level). */
    boosts?: LevelBoost[];
    /** Grass to mow (none: an older level). */
    grass?: LevelGrass[];
    /** The boulder course (none: no course). */
    course?: LevelCourse;
    markers: LevelMarker[];
    track?: LevelTrack;
    roads?: LevelRoads;
    /** Models placed about (a game that shows them: the bike's Scenery). */
    props?: LevelProp[];
}
