// LevelTypes.ts: a scene level's data (levels/*.json), what the level editor (web/, `npm run editor` with
// GAME=character) writes and the game builds (LevelBuilder.ts). Plain data: no THREE, so the editor can share it.
//
// Directions are quarter turns (`turns`): 0 faces +Z, 1 +X, 2 -Z, 3 -X. Heights are metres up from the ground (y 0).

/** A box: its middle (x, z), `w` across x, `d` along z, `h` tall from `base`. `ledge`: its top edges can be grabbed
 * (default true; a yellow lip shows them when it's tall enough). */
export interface LevelBlock { x: number; z: number; w: number; d: number; h: number; base?: number; color: string; ledge?: boolean }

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

/** Where the scene's own things go (the gym's: the player's start, the weapons, eggs, crates, targets, NPCs...). */
export type MarkerKind = 'spawn' | 'weapons' | 'eggs' | 'giant-egg' | 'crate' | 'target' | 'npc' | 'hat-shop' | 'pickup';
export const MARKER_KINDS: readonly MarkerKind[] = ['spawn', 'weapons', 'eggs', 'giant-egg', 'crate', 'target', 'npc', 'hat-shop', 'pickup'];
/** A spot the game puts something on. `model`: a pickup's (the economy pack's: economy/EconomyModelList.ts; default
 * coin); `size` its size (m; default the pack's for it). */
export interface LevelMarker { kind: MarkerKind; x: number; y: number; z: number; color?: string; model?: string; size?: number }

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

/** Road cells on a grid of `tile`-sized squares (core/roads/RoadGrid: each cell's piece comes from its neighbours). */
export interface LevelRoads { tile: number; cells: ([number, number] | [number, number, number])[] }

/** The game's own set pieces a level switches on (none by default). */
export interface LevelFeatures {
    /** The boulder course (game/BoulderCourse: its own place, the gym's north end; it starts you at its foot). */
    boulders?: boolean;
    /** The trap lane (game/GymTraps: a swinging axe, a stomper, an arrow trap; core/three/traps), with the boulder course
     * (its knockout and respawn). */
    traps?: boolean;
}

export interface SceneLevel {
    version: 1;
    name: string;
    features?: LevelFeatures;
    ground: { size: number; color: string; grid: boolean };
    blocks: LevelBlock[];
    stairs: LevelStairs[];
    signs: LevelSign[];
    ladders: LevelLadder[];
    movers: LevelMover[];
    markers: LevelMarker[];
    track?: LevelTrack;
    roads?: LevelRoads;
}
