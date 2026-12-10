// SafeSpot.ts: where the player last stood safely, to put them back there after a hazard (lava, a pit) instead of at the
// start. Each step, while standing on solid ground away from any hazard (`isSafe`, the game's test, given a margin so
// the spot isn't right at the edge), the spot is kept; `restore()` teleports them back facing the way they were.
//
//   const safe = new SafeSpot(controller, (p) => !inLava(p, 0.6));
//   safe.update();                       // each fixed step, after controller.step
//   if (inLava(controller.position, 0)) safe.restore();

import * as THREE from 'three';
import type { FreeController } from './FreeController';

export class SafeSpot {
    public readonly position = new THREE.Vector3();
    public heading = 0;
    /** A spot was kept yet (none: restore() does nothing). */
    public known = false;
    /** Also stable ground (the game's test: level, the whole footprint on it, not a loop): checked every few steps. */
    public stable?: (position: THREE.Vector3) => boolean;
    private steps = 0;

    public constructor(private readonly controller: FreeController, private readonly isSafe: (position: THREE.Vector3) => boolean) {}

    /** Keeps the spot while the player stands safe (on the ground, not hanging or climbing). */
    public update(): void {
        const controller = this.controller;
        if (controller.mode !== 'ground' || !controller.grounded || !this.isSafe(controller.position)) return;
        if (this.stable && (this.steps++ % 6 !== 0 || !this.stable(controller.position))) return;
        this.position.copy(controller.position);
        this.heading = controller.heading;
        this.known = true;
    }

    /** Back to the spot (false: none yet: the game sends them home). */
    public restore(): boolean {
        if (!this.known) return false;
        this.controller.teleport(this.position.clone().setY(this.position.y + 0.02), this.heading);
        return true;
    }

    /** Forgets the spot (a new run, a teleport elsewhere). */
    public reset(): void { this.known = false; }
}
