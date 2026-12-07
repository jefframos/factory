// ChunkDef.ts: a generated run's data (tools/gen-chunks.mjs writes them to game/chunks.ts; Chunk.ts builds one).

/** A toy block (frame: its middle, `w` across x, `d` along z, its `top`); `path: false`: off the way (a gem's). */
export interface ChunkBlock { x: number; z: number; w: number; d: number; top: number; color: string; path?: boolean }
/** A moving block: about its place, `amount` along `axis` (y: up and down), `speed` (radians a second). */
export interface ChunkMover extends ChunkBlock { axis: 'x' | 'y'; amount: number; speed: number }

/** A detour's pieces (tools/gen-chunks.mjs): on a block off the way, to the run's key (its last gem). */
export interface ChunkTrampoline { x: number; z: number; top: number; side?: boolean }
export interface ChunkSpinner { x: number; z: number; top: number; armLength?: number; speed?: number; side?: boolean }

/** A boulder ramp on the way (Boulders' Ramp, frame), and where a boulder's hit puts you back (its foot's block). */
export interface ChunkRamp { x: number; width: number; fromZ: number; toZ: number; fromTop: number; toTop: number; foot: [number, number, number] }

export interface ChunkDef {
    name: string;
    /** 0 (easy) to 1 (hard). */
    difficulty: number;
    length: number;
    /** The first block's top (where the way in arrives) and the last's (the way out). */
    start: number;
    end: number;
    /** The way out's middle across the end wall. */
    exitX: number;
    blocks: ChunkBlock[];
    movers: ChunkMover[];
    /** The detour's trampolines and spinners (none: no detour). */
    /** The detour's kind (what gen-chunks made: a note, the game builds from the pieces). */
    detour?: 'trampoline' | 'spinner';
    /** Boulder ramps on the way (walked up, boulders rolling down). */
    ramps?: ChunkRamp[];
    trampolines?: ChunkTrampoline[];
    spinners?: ChunkSpinner[];
    /** Gems (frame x, y, z): the last is the key's spot (a run with a key to find). */
    gems: [number, number, number][];
}
