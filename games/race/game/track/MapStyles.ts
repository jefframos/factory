// MapStyles.ts
//
// The race's maps: each a whole look for the same endless road. Its sky (a picture, or one drawn), the fog and its haze,
// the light, the road, its kerbs and the ground beside it, the mountains far off, what stands by the road.
//
//  - SYNTHWAVE: night falling, a deep violet sky full of stars, the big striped sun setting into a magenta haze, a neon grid
//    on the black ground, the road dark with glowing cyan edges and pink lanes, black palms, mountains outlined in neon.
//  - COAST: the sunny one (a cloudy blue sky picture, green grass, palms and trees).
//
// SYNTHWAVE for now (MAP_PICK.map); 'auto': the races take them in turn; the debug picks one.

/** The road's look (TrackMesh): its colours, the kerbs', the ground's beside it; a grid on the ground (its colour, how many cells a texture tile, a tile's size in units); how much it glows (0: lit only by the lights, 1: all its own light). */
export interface TrackLook {
    asphalt: string;
    asphaltBand: string;
    grain: string;
    grainLight: string;
    edge: string;
    dash: string;
    kerbA: string;
    kerbB: string;
    grass: number;
    grassDark: number;
    grid: string | null;
    gridCells: number;
    gridTile: number;
    glow: number;
}

/** A drawn sky: its colours top to the horizon (with how far down each is, 0 to 0.5), the sun (its colours top and bottom, size and height in degrees, its stripes), stars. */
export interface DrawnSky {
    stops: [number, string][];
    sun: { top: string; bottom: string; radius: number; up: number; stripes: number; glow: string } | null;
    stars: number;
}

/**
 * The islands and the links' look: the rock under an island (its colour at the top and at the bottom, a line along its
 * lip or none), what's far below the islands (the sea, the void's grid); a loop's track (its colour, its lane lines, its
 * walls), a wind tunnel's colour; how much they glow (as the road's).
 */
export interface LinkLook {
    rockTop: string;
    rockBottom: string;
    rockLine: string | null;
    below: number;
    loop: string;
    loopLine: string;
    loopWall: string;
    tube: string;
    glow: number;
}

/** The cars' effects in this map: the wheels' light trails, the nitro's, skid marks (glowing, or dark), the speed lines. */
export interface FxLook {
    trail: number;
    nitro: number;
    skid: number;
    skidGlow: boolean;
    lines: number;
}

export interface MapStyle {
    id: string;
    /** The sky: a picture (in the models' world folder) or drawn. */
    sky: { picture: string } | { drawn: DrawnSky };
    /** The fog's colour (the haze at the horizon: the sky meets it there), from and to (units). */
    fog: number;
    fogNear: number;
    fogFar: number;
    /** The light: the sky's and the ground's (hemisphere) and how strong; the sun's colour and strength. */
    hemi: [number, number, number];
    sun: [number, number];
    /** The ground far under the road (its colour). */
    ground: number;
    road: TrackLook;
    /** The mountains: far ring, near ring (their colours), and a line along their ridges (null: none). */
    mountains: { far: number; near: number; edge: string | null; edgeNear: string | null };
    /** What stands by the road, each chunk: palms (their colour times theirs: white keeps it), trees, lamps. */
    scenery: { palms: number; palmTint: number; trees: number; lamps: number };
    links: LinkLook;
    fx: FxLook;
}

export const SYNTHWAVE: MapStyle = {
    id: 'synthwave',
    sky: {
        drawn: {
            stops: [[0, '#0c0434'], [0.22, '#24095c'], [0.36, '#541784'], [0.45, '#b02a92'], [0.5, '#ff5c9c']],
            sun: { top: '#fff06e', bottom: '#fa3592', radius: 15, up: 7, stripes: 7, glow: 'rgba(250, 80, 165, 0.5)' },
            stars: 420,
        },
    },
    fog: 0x7c2688,
    fogNear: 70,
    fogFar: 330,
    // (The light: violet from above, bright (the night was too dark); the sun's near white, so a car's white stays white.)
    hemi: [0xcdbaff, 0x3c1a62, 1.55],
    sun: [0xfff0f6, 1.9],
    ground: 0x1a0832,
    road: {
        asphalt: '#33224f', asphaltBand: '#2c1d46', grain: '#271a3f', grainLight: '#433064',
        edge: '#2fe2f6', dash: '#f04ade', kerbA: '#e936c6', kerbB: '#2acbea',
        grass: 0x1e0b36, grassDark: 0x1e0b36, grid: '#ec36cf', gridCells: 2, gridTile: 16, glow: 0.72,
    },
    mountains: { far: 0x41187a, near: 0x2b0e52, edge: '#ec36cf', edgeNear: '#2fe2f6' },
    scenery: { palms: 6, palmTint: 0x2c1146, trees: 0, lamps: 1 },
    links: {
        rockTop: '#3d1563', rockBottom: '#12061f', rockLine: '#2fe2f6', below: 0x1a0832,
        loop: '#4e1878', loopLine: '#f04ade', loopWall: '#2fe2f6', tube: '#2fe2f6', glow: 0.8,
    },
    fx: { trail: 0xff2e7e, nitro: 0x2fd6ff, skid: 0xff4fd8, skidGlow: true, lines: 0xc8f6ff },
};

export const COAST: MapStyle = {
    id: 'coast',
    sky: { picture: 'world/sky.jpg' },
    fog: 0xc4dcf4,
    fogNear: 130,
    fogFar: 340,
    hemi: [0xeaf4ff, 0x6a8a4a, 1.7],
    sun: [0xfff0d0, 2.4],
    ground: 0x5cc94a,
    road: {
        asphalt: '#5d616b', asphaltBand: '#52565f', grain: '#4a4e57', grainLight: '#565b64',
        edge: '#f4f4f4', dash: '#f4f4f4', kerbA: '#e8302c', kerbB: '#f6f6f6',
        grass: 0x6fd352, grassDark: 0x5cbf43, grid: null, gridCells: 1, gridTile: 16, glow: 0,
    },
    mountains: { far: 0x9fb6dc, near: 0x7c9fc4, edge: null, edgeNear: null },
    scenery: { palms: 7, palmTint: 0xffffff, trees: 2, lamps: 1 },
    links: {
        rockTop: '#8c6a47', rockBottom: '#3f322c', rockLine: null, below: 0x2f8ccc,
        loop: '#ff7a1a', loopLine: '#ffd34a', loopWall: '#ff9a3c', tube: '#e8f6ff', glow: 0.15,
    },
    fx: { trail: 0xff3a2a, nitro: 0x3fb4ff, skid: 0x161616, skidGlow: false, lines: 0xffffff },
};

export const MAPS: MapStyle[] = [SYNTHWAVE, COAST];

/** Which map: 'auto' (the races take them in turn, the first SYNTHWAVE), or a map's id (SYNTHWAVE for now). */
export const MAP_PICK = { map: 'synthwave' };

/** The map for race `n` (from 0). */
export function mapFor(n: number): MapStyle {
    return MAPS.find((map) => map.id === MAP_PICK.map) ?? MAPS[n % MAPS.length];
}
