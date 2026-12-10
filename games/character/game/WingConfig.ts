// WingConfig.ts: the package's wing pairs (Wings.ts wears them) and what each does to the controller: plain data and
// one helper, no models (tests and other games can use it without the loader).

import type { FreeController } from './FreeController';

export interface WingDesign { id: string; label: string; jumps: number; lift: number }

export const WINGS = {
    /** The pairs the package has (Eggs has more: its own shop). Jumps before landing, and each air jump's strength (of a
     *  jump's speed: its height goes with the square: 1.15 is about a third higher than a ground jump). */
    designs: [
        { id: 'angel', label: 'Angel Wings', jumps: 2, lift: 1 },
        { id: 'fairy', label: 'Fairy Wings', jumps: 3, lift: 1.05 },
        { id: 'fire', label: 'Fire Wings', jumps: 4, lift: 1.1 },
        { id: 'gold', label: 'Gold Wings', jumps: 5, lift: 1.15 },
    ] as WingDesign[],
    /** On the back (m, × the character's height ÷ 1.8): each wing's size, its root's distance from the middle, the gap
     *  between the back's surface and the roots (Wings measures the surface; `back`: the guess when it can't), how far
     *  up from the shoulders; the tips' sweep back (rad); the flap (s; rad). */
    size: 0.85, root: 0.08, gap: 0.03, back: 0.22, up: -0.3, spread: 0.45, flap: { seconds: 0.35, angle: 0.9 },
    /** The idle flutter (rad, per s). */
    flutter: { angle: 0.08, speed: 3 },
};

/** A design by id. */
export function wingDesign(id: string | undefined): WingDesign | undefined {
    return WINGS.designs.find(design => design.id === id);
}

/** Into the controller: the pair's jumps and lift (none: `base` jumps at the package's air-jump strength). */
export function wingJumps(controller: FreeController, design: WingDesign | undefined, base: number, baseLift = 0.9): void {
    controller.settings.maxJumps = Math.max(base, design?.jumps ?? 0);
    controller.settings.airJumpScale = design && design.jumps >= base ? Math.max(design.lift, baseLift) : baseLift;
}
