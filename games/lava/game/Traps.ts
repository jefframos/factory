// Traps.ts
//
// Core's timed traps (core/three/traps: Pendulum, Stomper) as lava hazards: each one a touch knocks you back to its
// `back` (world), shoved the way the trap shoves (`knock`: across, up). One group per kind, its LAVA_FX switch (off:
// hidden and harmless). The wings make them (axes(), stompers()); laid out in the wing's frame.

import * as THREE from 'three';
import { Pendulum, loadAxe } from 'core/three/traps/Pendulum';
import { Stomper } from 'core/three/traps/Stomper';
import type { Trap } from 'core/three/traps/Trap';
import { LAVA_FX, PENDULUMS, STOMPERS } from './LavaConfig';
import { CEILING_HEIGHT, directionToWorld, type Hazard, type HazardHit, type WingKit } from './Wing';

export class TrapHazards implements Hazard {
    public readonly view = new THREE.Group();
    private readonly hit: HazardHit = { back: new THREE.Vector3(), push: new THREE.Vector3() };

    public constructor(name: string, private readonly on: () => boolean, private readonly knock: readonly [number, number],
        private readonly traps: readonly { trap: Trap; back: THREE.Vector3 }[]) {
        this.view.name = name;
        for (const { trap } of traps) this.view.add(trap.view);
    }

    public update(delta: number): void {
        this.view.visible = this.on();
        if (!this.view.visible) return;
        for (const { trap } of this.traps) trap.update(delta);
    }

    public hits(feet: THREE.Vector3, height: number, radius: number): HazardHit | undefined {
        if (!this.on()) return undefined;
        for (const { trap, back } of this.traps) {
            const push = trap.touch(feet, height, radius);
            if (!push) continue;
            const flat = Math.hypot(push.x, push.z) || 1;
            this.hit.back.copy(back);
            this.hit.push.set(push.x / flat * this.knock[0], this.knock[1], push.z / flat * this.knock[0]);
            return this.hit;
        }
        return undefined;
    }

    public dispose(): void {
        for (const { trap } of this.traps) trap.dispose();
        this.view.removeFromParent();
    }
}

/** An axe swinging across the way (the wing's frame): its head at `x, top + 0.9, z` at the bottom of its swing, swinging
 * along `axis`; `phase` staggers them; `back`: where a hit puts you (frame x, y, z). */
export interface AxeDef { x: number; z: number; top: number; axis: 'x' | 'z'; phase?: number; back: [number, number, number] }

export function axes(w: WingKit, defs: readonly AxeDef[]): TrapHazards {
    const { length, amplitude, period, knock } = PENDULUMS;
    const pendulums = defs.map(def => {
        const along = directionToWorld(w.frame, def.axis === 'x' ? 1 : 0, 0, def.axis === 'z' ? 1 : 0);
        const pivot = def.top + 0.9 + length;
        const trap = new Pendulum({ length, amplitude, period, phase: def.phase ?? 0, hang: Math.max(0, CEILING_HEIGHT - pivot) })
            .place(w.world(def.x, pivot, def.z), along);
        return { trap, back: w.world(...def.back) };
    });
    // (The blade once the axe's loaded: till then, the rod (it hits the same).)
    void loadAxe().then(model => { for (const { trap } of pendulums) trap.setBlade(model); }).catch(error => console.error('[lava] axe', error));
    return new TrapHazards('Axes', () => LAVA_FX.pendulums, knock as [number, number], pendulums);
}

/** A stomper over a block (the wing's frame): its middle, its footprint, the block's `top`; `back` as an axe's. */
export interface StomperDef { x: number; z: number; width: number; depth: number; top: number; phase?: number; back: [number, number, number] }

export function stompers(w: WingKit, defs: readonly StomperDef[]): TrapHazards {
    const { rise, period, knock } = STOMPERS;
    const traps = defs.map(def => ({
        trap: new Stomper({ width: def.width, depth: def.depth, rise, period, phase: def.phase ?? 0, ceiling: CEILING_HEIGHT - def.top })
            .place(w.world(def.x, def.top, def.z), w.frame.turns * Math.PI / 2),
        back: w.world(...def.back),
    }));
    return new TrapHazards('Stompers', () => LAVA_FX.stompers, knock as [number, number], traps);
}
