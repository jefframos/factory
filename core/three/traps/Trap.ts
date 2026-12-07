// Trap.ts
//
// What every timed trap in core/three/traps is (Pendulum, Stomper): a view to add to the scene, a clock to run, and a
// touch test against a standing body (a capsule: feet, height, radius, world). A touch gives the way it shoves (world,
// a unit vector: flat, plus a little up); the game decides what a touch does (a knock back, a life lost...).
//
//   const trap = new Pendulum({ ... }).place(pivot, along);
//   scene.add(trap.view);
//   each frame: trap.update(delta); const push = trap.touch(feet, height, radius); if (push) ...

import type * as THREE from 'three';

export interface Trap {
    readonly view: THREE.Object3D;
    update(delta: number): void;
    /** The shove (world, unit) if it's touching a body standing at `feet` (`height` tall, `radius` round); else none. */
    touch(feet: THREE.Vector3, height: number, radius: number): THREE.Vector3 | undefined;
    dispose(): void;
}

/** Seconds into a repeating cycle `period` long, started `phase` (0 to 1) of the way in. */
export function cycleTime(clock: number, period: number, phase: number): number {
    const t = (clock / period + phase) % 1;
    return (t < 0 ? t + 1 : t) * period;
}
