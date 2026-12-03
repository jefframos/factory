// Levels.ts
//
// The race is a run of levels. Each level is a seed: its track, its things on the road and its rivals are made from it,
// so a level played again is the same race (lost: the same level again; won in 1st: the next one).
// Each level brings something in, a little at a time (PLANS): the first only a few ramps; then boost pads; then loops;
// then islands and bridges; then wind tunnels; then everything, the magnet a rare treat. Past the plans, all of it.
// Each has its sky (THEMES: dusk, ocean, ember, aurora, candy...), so the levels look apart; each a little longer.

import type { MapStyle } from '../track/MapStyles';
import type { ROUTE } from '../track/TrackGenerator';

/** On (off: everything every race, as before); how much longer each level is (units), on the race's own growth. */
export const LEVELS = { on: true, longer: 30 };

/** What a level has: its route (islands or one land; which links), ramps (how spread: 1 normal), pads, the magnet. */
export interface LevelPlan {
    route: Partial<typeof ROUTE>;
    ramps: number;
    pads: boolean;
    magnet: boolean;
    /** What it brings in (said at its start), if anything. */
    brings: string | null;
}

const EVERYTHING: LevelPlan = { route: { islands: true, loops: true, tubes: true, bridges: true }, ramps: 1, pads: true, magnet: true, brings: null };

/** The first levels, one thing more each. */
const PLANS: LevelPlan[] = [
    { route: { islands: false, loops: false }, ramps: 1.6, pads: false, magnet: false, brings: 'RAMPS' },
    { route: { islands: false, loops: false }, ramps: 1.3, pads: true, magnet: false, brings: 'BOOST PADS' },
    { route: { islands: false, loops: true }, ramps: 1.3, pads: true, magnet: false, brings: 'LOOPS' },
    { route: { islands: true, loops: true, tubes: false, bridges: true }, ramps: 1.2, pads: true, magnet: false, brings: 'ISLANDS' },
    { route: { islands: true, loops: true, tubes: true, bridges: true }, ramps: 1.1, pads: true, magnet: false, brings: 'WIND TUNNELS' },
    { ...EVERYTHING, brings: 'MAGNETS' },
];

/** Level `level`'s plan (from 0). */
export function levelPlan(level: number): LevelPlan {
    if (!LEVELS.on) return EVERYTHING;
    return PLANS[level] ?? EVERYTHING;
}

/** Level `level`'s seed (its track; its things and rivals from it too). */
export function levelSeed(level: number): number {
    return level * 7919 + 13;
}

/** A sky and its road's neon: the sky's colours top to horizon, its sun, the haze, the light, the road's lines, the ridges. */
interface Theme {
    id: string;
    stops: [number, string][];
    sun: { top: string; bottom: string; glow: string };
    fog: number;
    hemi: number;
    grid: string;
    edge: string;
    dash: string;
    ridge: string;
    ridgeNear: string;
}

/** The skies, a level each in turn (the first: the synthwave dusk as it was). */
export const THEMES: Theme[] = [
    {
        id: 'dusk', stops: [[0, '#0c0434'], [0.22, '#24095c'], [0.36, '#541784'], [0.45, '#b02a92'], [0.5, '#ff5c9c']],
        sun: { top: '#fff06e', bottom: '#fa3592', glow: 'rgba(250, 80, 165, 0.5)' }, fog: 0x7c2688, hemi: 0xcdbaff,
        grid: '#ec36cf', edge: '#2fe2f6', dash: '#f04ade', ridge: '#ec36cf', ridgeNear: '#2fe2f6',
    },
    {
        id: 'ocean', stops: [[0, '#020a2c'], [0.22, '#062058'], [0.36, '#0b3f86'], [0.45, '#1680b8'], [0.5, '#46d4ff']],
        sun: { top: '#e6fdff', bottom: '#22a6ff', glow: 'rgba(60, 190, 255, 0.5)' }, fog: 0x1c4f8c, hemi: 0xb8dcff,
        grid: '#2fe2f6', edge: '#ff4fd8', dash: '#8df3ff', ridge: '#2fe2f6', ridgeNear: '#ff4fd8',
    },
    {
        id: 'ember', stops: [[0, '#170207'], [0.22, '#3a0612'], [0.36, '#741326'], [0.45, '#cf3a20'], [0.5, '#ffb04a']],
        sun: { top: '#fff4a6', bottom: '#ff4a1a', glow: 'rgba(255, 120, 40, 0.5)' }, fog: 0x8a2c1e, hemi: 0xffc7a8,
        grid: '#ff7a2e', edge: '#ffd23c', dash: '#ff4a6a', ridge: '#ff7a2e', ridgeNear: '#ffd23c',
    },
    {
        id: 'aurora', stops: [[0, '#010c14'], [0.22, '#03262c'], [0.36, '#074a42'], [0.45, '#17a06c'], [0.5, '#82ffb6']],
        sun: { top: '#f2ffd6', bottom: '#2bff88', glow: 'rgba(60, 255, 150, 0.45)' }, fog: 0x145c4a, hemi: 0xbaffdc,
        grid: '#39ff6a', edge: '#8a3dff', dash: '#b4ffd0', ridge: '#39ff6a', ridgeNear: '#8a3dff',
    },
    {
        id: 'candy', stops: [[0, '#16021f'], [0.22, '#3e0a4c'], [0.36, '#8a1a7c'], [0.45, '#ff5ab0'], [0.5, '#ffd2ea']],
        sun: { top: '#ffffff', bottom: '#ff7ad0', glow: 'rgba(255, 140, 210, 0.55)' }, fog: 0x9c2c7c, hemi: 0xffd0f0,
        grid: '#ff7ad0', edge: '#ffffff', dash: '#ffd23c', ridge: '#ff7ad0', ridgeNear: '#ffffff',
    },
];

/** Level `level`'s look: the map (its drawn sky) in that level's theme (the themes in turn). */
export function themedMap(base: MapStyle, level: number): MapStyle {
    if (!LEVELS.on || !('drawn' in base.sky)) return base;
    const theme = THEMES[level % THEMES.length];
    const sky = base.sky.drawn;
    return {
        ...base,
        id: `${base.id}-${theme.id}`,
        sky: { drawn: { ...sky, stops: theme.stops, sun: sky.sun ? { ...sky.sun, ...theme.sun } : null } },
        fog: theme.fog,
        hemi: [theme.hemi, base.hemi[1], base.hemi[2]],
        road: { ...base.road, grid: base.road.grid ? theme.grid : base.road.grid, edge: theme.edge, dash: theme.dash, kerbA: theme.grid, kerbB: theme.edge },
        mountains: { ...base.mountains, edge: theme.ridge, edgeNear: theme.ridgeNear },
        links: { ...base.links, rockLine: theme.edge, loopLine: theme.dash, loopWall: theme.edge, tube: theme.edge },
    };
}
