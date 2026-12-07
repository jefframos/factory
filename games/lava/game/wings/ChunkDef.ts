// ChunkDef.ts: a generated run's data (tools/gen-chunks.mjs writes them to game/chunks.ts; Chunk.ts builds one).

/** A toy block (frame: its middle, `w` across x, `d` along z, its `top`); `path: false`: off the way (a gem's). */
export interface ChunkBlock { x: number; z: number; w: number; d: number; top: number; color: string; path?: boolean }
/** A moving block: about its place, `amount` along `axis` (y: up and down), `speed` (radians a second). */
export interface ChunkMover extends ChunkBlock { axis: 'x' | 'y'; amount: number; speed: number }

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
    /** Gems (frame x, y, z). */
    gems: [number, number, number][];
}
