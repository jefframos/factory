// TrapShapes.ts: a level's traps (LevelTypes' `traps`) as plain shapes: the posts and beams round each (boxes), where
// the moving part sits, how far it reaches, and where a hit sends you back to. No THREE, so the level editor draws
// exactly what the game (game/GymTraps.ts) builds.
//
// A trap faces along its `turns` (0: +z, 1: +x, 2: -z, 3: -x): that's the way you run past it. The axe swings across
// that way, the arrows shoot across it (from the left post to the right), the stomper's beam spans it.

import type { LevelTrap, TrapKind } from './LevelTypes';

export const TRAP_KINDS: readonly TrapKind[] = ['axe', 'stomper', 'arrows', 'spinner', 'trampoline'];

/** The sizes (m): the gantries' posts out each side; the axe's pivot height and head over the floor at the bottom of
 *  its swing, its widest swing (rad); the stomper's beam height, its slab, its rise; the arrows' reach out each side and
 *  height; the spinner's bars' length; the trampoline's pad radius and height. */
export const TRAP_SIZE = {
    posts: 5.4,
    axe: { pivot: 6, head: 1.25, amplitude: 0.9 },
    stomper: { top: 5.4, slab: 2.2, rise: 2.6 },
    arrows: { reach: 5.76, height: 1.1 },
    spinner: { arm: 5, hub: 0.9 },
    trampoline: { radius: 1.3, height: 0.55 },
};

/** Its way along (forward) and across (its right: the arrows fly this way), unit x and z. */
export function trapFrame(trap: Pick<LevelTrap, 'turns'>): { forward: [number, number]; across: [number, number] } {
    const angle = (trap.turns ?? 0) * Math.PI / 2;
    const [fx, fz] = [Math.round(Math.sin(angle)), Math.round(Math.cos(angle))];
    return { forward: [fx, fz], across: [fz, -fx] };
}

/** A box: its middle and size (x, y, z), solid or not (a beam overhead isn't in the way). */
export interface TrapBox { center: [number, number, number]; size: [number, number, number]; solid: boolean }

/** The posts and beams round a trap (none for the spinner and trampoline: they're their own). */
export function trapBoxes(trap: LevelTrap): TrapBox[] {
    const { across } = trapFrame(trap);
    // (A size along `across` and one along the way: onto x and z.)
    const sized = (a: number, h: number, f: number): [number, number, number] => across[0] ? [a, h, f] : [f, h, a];
    const at = (out: number, y: number): [number, number, number] => [trap.x + across[0] * out, y, trap.z + across[1] * out];
    const { posts } = TRAP_SIZE;
    if (trap.kind === 'axe' || trap.kind === 'stomper') {
        const top = trap.kind === 'axe' ? TRAP_SIZE.axe.pivot + 0.35 : TRAP_SIZE.stomper.top;
        return [
            { center: at(-posts, top / 2), size: sized(0.4, top, 0.4), solid: true },
            { center: at(posts, top / 2), size: sized(0.4, top, 0.4), solid: true },
            { center: at(0, top + 0.15), size: sized(posts * 2 + 0.4, 0.3, 0.4), solid: false },
        ];
    }
    if (trap.kind === 'arrows') {
        const { reach } = TRAP_SIZE.arrows;
        return [
            { center: at(-reach - 0.35, 1.1), size: sized(0.6, 2.2, 0.8), solid: true },
            { center: at(reach + 0.35, 1.1), size: sized(0.6, 2.2, 0.8), solid: true },
        ];
    }
    return [];
}

/** Where a hit puts you back (a few steps before it, facing along it); the spinner's throw has none. */
export function trapBack(trap: LevelTrap): { x: number; z: number; heading: number } | undefined {
    const { forward } = trapFrame(trap);
    const before = trap.kind === 'axe' ? 3 : trap.kind === 'stomper' ? 2.6 : trap.kind === 'arrows' ? 2.4 : 0;
    if (!before) return undefined;
    return { x: trap.x - forward[0] * before, z: trap.z - forward[1] * before, heading: Math.atan2(forward[0], forward[1]) };
}
