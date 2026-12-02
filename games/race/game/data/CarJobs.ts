// CarJobs.ts
//
// What a car needs, and the tools for it. Every car is dirty (the sponge); some also have crusted mud the sponge can't
// shift (the power washer), grimy windows (the glass cloth), or want waxing once clean (the wax). The first cars teach one
// tool each: the first only needs the sponge, the second brings the power washer, the third the glass cloth, the fourth the
// wax; after that, each car's a mix (the same car number always the same mix).

/** The tools, in the toolbar's order. */
export const TOOLS = ['sponge', 'washer', 'cloth', 'wax', 'spray', 'detail', 'bucket'] as const;
export type Tool = (typeof TOOLS)[number];

/**
 * The styling (painting, detailing) isn't open yet: it comes later. Its tools aren't got, no car asks for a paint job.
 * (Progression's PAINT TEST still brings it in.)
 */
export const STYLING_OPEN = true;

/**
 * The styling, brought in as the cleaning tools are: the paint gun comes with this car (it asks for a colour), the stickers
 * with this one (it asks for a sticker); after that, painting and stickers are the player's own choice once a car's clean
 * (and some cars ask for them).
 */
export const STYLE_FROM = { spray: 5, detail: 7 };

/**
 * The tools in their sections, in the dock's order: the wash, the finish (both always shown, locked tools too), and the
 * styling (shown once one of its tools is got). Each section's picture (the tasks' and the stages').
 */
export const SECTIONS: { id: 'wash' | 'finish' | 'style'; tools: Tool[]; always: boolean; icon: string }[] = [
    { id: 'wash', tools: ['sponge', 'washer'], always: true, icon: 'water' },
    { id: 'finish', tools: ['cloth', 'wax'], always: true, icon: 'sparkle' },
    { id: 'style', tools: ['bucket', 'spray', 'detail'], always: false, icon: 'brush' },
];

/** What's on a car to clean (as DirtyCar holds it): loose dirt, crusted mud, grime on the glass, paint not yet waxed. */
export type Layer = 'dirt' | 'caked' | 'grime' | 'bare' | 'coat';

/** What a car needs beyond the sponge. */
export interface Jobs {
    caked: boolean;
    grime: boolean;
    wax: boolean;
    /** How much of it's dirty (0 to 1: patches, more low down; 1 or none: all of it). */
    cover?: number;
    /** A new colour for its paint (the paint only), sprayed on last; none: as it is. */
    paint?: number;
    /** A sticker it asks for (DECALS' number), anywhere on it; none: no sticker asked for. */
    decal?: number;
}

/** The details that can be put on a car (DirtyCar's decal shapes, in this order). */
export const DECALS = ['star', 'ring', 'heart', 'diamond', 'checker'] as const;
export type Decal = (typeof DECALS)[number];

/** The colours a car may be painted. */
export const PAINTS = [0xd8242a, 0x2a6ee0, 0x2fb24a, 0xffc21f, 0x8a3ad8, 0xff7a1f, 0x1b1e24, 0xf2f2f2, 0xff5fa8, 0x27c4d8];

/** Each tool: its name, the layer it's for (none: the detailing, which is the player's own), the car (0: the first) it comes with. */
export const TOOL_INFO: Record<Tool, { name: string; layer: Layer | null; from: number; hint: string }> = {
    sponge: { name: 'SPONGE', layer: 'dirt', from: 0, hint: 'SCRUB THE DIRT OFF!' },
    washer: { name: 'POWER WASHER', layer: 'caked', from: 1, hint: 'HOLD THE POWER WASHER ON THE CRUSTY MUD' },
    cloth: { name: 'GLASS CLOTH', layer: 'grime', from: 2, hint: 'WIPE THE WINDOWS WITH THE GLASS CLOTH' },
    wax: { name: 'WAX', layer: 'bare', from: 3, hint: 'RUB WAX ON THE CLEAN PAINT TO MAKE IT SHINE' },
    spray: { name: 'PAINT', layer: 'coat', from: STYLING_OPEN ? STYLE_FROM.spray : Infinity, hint: 'SPRAY THE NEW COLOUR ON' },
    bucket: { name: 'PAINT BUCKET', layer: null, from: Infinity, hint: 'TAP THE CAR TO PAINT IT ALL' },
    detail: { name: 'STICKERS', layer: null, from: STYLING_OPEN ? STYLE_FROM.detail : Infinity, hint: 'TAP THE CAR TO PUT THE STICKER ON' },
};

/** After the first cars: how likely each job is. */
const MIX = { caked: 0.65, grime: 0.6, wax: 0.7, paint: 0.25, decal: 0.2 };

/** Debug (Tuning): every job on every car. */
export const JOBS_DEBUG = { all: false };

/** The tools the player has by car `n` (0: the first). */
export function toolsFor(n: number): Tool[] {
    return TOOLS.filter((tool) => n >= TOOL_INFO[tool].from);
}

/** What car `n` needs. */
export function jobsFor(n: number): Jobs {
    if (JOBS_DEBUG.all) return { caked: true, grime: true, wax: true };
    switch (n) {
        case 0:
            // (The first: a light first wash, dirty in patches.)
            return { caked: false, grime: false, wax: false, cover: 0.5 };
        case 1:
            return { caked: true, grime: false, wax: false };
        case 2:
            return { caked: false, grime: true, wax: false };
        case 3:
            return { caked: true, grime: true, wax: true };
    }
    // (The cars that bring the styling: a light wash, then what they ask for.)
    if (STYLING_OPEN && n === STYLE_FROM.spray) return { caked: false, grime: false, wax: false, cover: 0.6, paint: PAINTS[1] };
    if (STYLING_OPEN && n === STYLE_FROM.detail) return { caked: false, grime: false, wax: false, cover: 0.6, decal: 0 };
    const roll = (salt: number) => {
        const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
        return x - Math.floor(x);
    };
    const jobs: Jobs = { caked: roll(1) < MIX.caked, grime: roll(2) < MIX.grime, wax: roll(3) < MIX.wax };
    if (STYLING_OPEN && n > STYLE_FROM.spray && roll(4) < MIX.paint) jobs.paint = PAINTS[Math.floor(roll(5) * PAINTS.length)];
    if (STYLING_OPEN && n > STYLE_FROM.detail && roll(6) < MIX.decal) jobs.decal = Math.floor(roll(7) * DECALS.length);
    // (Never just the sponge again.)
    if (!jobs.caked && !jobs.grime && !jobs.wax) jobs.wax = true;
    return jobs;
}

/** The tool a car brings for the first time (its hint is shown), if any. */
export function newToolFor(n: number): Tool | null {
    return TOOLS.find((tool) => tool !== 'sponge' && TOOL_INFO[tool].from === n) ?? null;
}
