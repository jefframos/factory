// Traps.ts
//
// Core's timed traps (core/three/traps: Pendulum, Stomper) as lava hazards: each one a touch knocks you back to its
// `back` (world), shoved the way the trap shoves (`knock`: across, up). One group per kind, its LAVA_FX switch (off:
// hidden and harmless). The wings make them (axes(), stompers()); laid out in the wing's frame.
// And the ones that move you and play on (no knock back): trampolines() (land on one: launched up) and spinners() (a bar
// throws you; the hub's top is safe). Their pad and hub are solid (hidden colliders).

import * as THREE from 'three';
import { Pendulum, loadAxe } from 'core/three/traps/Pendulum';
import { Spinner } from 'core/three/traps/Spinner';
import { Stomper } from 'core/three/traps/Stomper';
import { Trampoline } from 'core/three/traps/Trampoline';
import type { Trap } from 'core/three/traps/Trap';
import { LAVA_FX, PENDULUMS, SPINNERS, STOMPERS, TRAMPOLINES } from './LavaConfig';
import { CEILING_HEIGHT, directionToWorld, type Hazard, type HazardBody, type HazardHit, type WingKit } from './Wing';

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

/** An axe swinging across the way (the wing's frame): its head at `x, top + PENDULUMS.head, z` at the bottom of its swing, swinging
 * along `axis`; `phase` staggers them; `back`: where a hit puts you (frame x, y, z). */
export interface AxeDef { x: number; z: number; top: number; axis: 'x' | 'z'; phase?: number; back: [number, number, number] }

export function axes(w: WingKit, defs: readonly AxeDef[]): TrapHazards {
    const { length, amplitude, period, head, knock } = PENDULUMS;
    const pendulums = defs.map(def => {
        const along = directionToWorld(w.frame, def.axis === 'x' ? 1 : 0, 0, def.axis === 'z' ? 1 : 0);
        const pivot = def.top + head + length;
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

/** A trampoline on a block (the wing's frame): its middle, the block's `top`; `radius` (default TRAMPOLINES.radius).
 * `side`: on a detour, off the way (the editor's score counts it less). */
export interface TrampolineDef { x: number; z: number; top: number; radius?: number; side?: boolean }

/** Trampolines: stand on one, launched up (higher holding jump). */
export class TrampolineHazards implements Hazard {
    public readonly view = new THREE.Group();
    private readonly up = new THREE.Vector3();

    public constructor(private readonly pads: readonly Trampoline[]) {
        this.view.name = 'Trampolines';
        for (const pad of pads) this.view.add(pad.view);
    }

    public update(delta: number): void {
        this.view.visible = LAVA_FX.trampolines;
        if (this.view.visible) for (const pad of this.pads) pad.update(delta);
    }

    public hits(): HazardHit | undefined { return undefined; }

    public act(_delta: number, body: HazardBody): void {
        if (!LAVA_FX.trampolines) return;
        for (const pad of this.pads) {
            // (Its wobble runs in update: here only whether to launch.)
            const speed = pad.step(0, body.position, body.grounded, body.holdingJump);
            if (!speed) continue;
            body.launch(this.up.set(0, speed, 0));
            return;
        }
    }

    public dispose(): void {
        for (const pad of this.pads) pad.dispose();
        this.view.removeFromParent();
    }
}

export function trampolines(w: WingKit, defs: readonly TrampolineDef[]): TrampolineHazards {
    const { radius, bounce, boost } = TRAMPOLINES;
    const pads = defs.map(def => {
        const r = def.radius ?? radius;
        const pad = new Trampoline({ radius: r, bounce, boost }).place(w.world(def.x, def.top, def.z));
        // (Its collider: the square inside the round pad, the pad's top.)
        const box = pad.box;
        w.hidden(def.x, def.z, box.max.x - box.min.x, box.max.z - box.min.z, box.max.y - box.min.y, def.top);
        return pad;
    });
    return new TrampolineHazards(pads);
}

/** A spinner on a block (the wing's frame): its middle, the block's `top`; its bars' reach and speed (defaults SPINNERS);
 * `side` as a trampoline's. */
export interface SpinnerDef { x: number; z: number; top: number; armLength?: number; speed?: number; side?: boolean }

/** Spinners: a bar throws you (across and up: play on, a moment immune after); the hub's top is safe. */
export class SpinnerHazards implements Hazard {
    public readonly view = new THREE.Group();
    private immune = 0;
    private readonly throwBy = new THREE.Vector3();

    public constructor(private readonly spinners: readonly Spinner[]) {
        this.view.name = 'Spinners';
        for (const spinner of spinners) this.view.add(spinner.view);
    }

    public update(delta: number): void {
        this.view.visible = LAVA_FX.spinners;
        if (this.view.visible) for (const spinner of this.spinners) spinner.update(delta);
    }

    public hits(): HazardHit | undefined { return undefined; }

    public act(delta: number, body: HazardBody): void {
        this.immune = Math.max(0, this.immune - delta);
        if (!LAVA_FX.spinners || this.immune > 0) return;
        for (const spinner of this.spinners) {
            const push = spinner.touch(body.position, body.height, body.settings.bodyRadius);
            if (!push) continue;
            const flat = Math.hypot(push.x, push.z) || 1;
            const [across, up] = SPINNERS.knock;
            body.launch(this.throwBy.set(push.x / flat * across, up, push.z / flat * across));
            this.immune = SPINNERS.immune;
            return;
        }
    }

    public dispose(): void {
        for (const spinner of this.spinners) spinner.dispose();
        this.view.removeFromParent();
    }
}

export function spinners(w: WingKit, defs: readonly SpinnerDef[]): SpinnerHazards {
    const { hubRadius, hubHeight, arms, armLength, armHeight, speed } = SPINNERS;
    const made = defs.map(def => {
        const spinner = new Spinner({ hubRadius, hubHeight, arms, armLength: def.armLength ?? armLength, armHeight, speed: def.speed ?? speed })
            .place(w.world(def.x, def.top, def.z));
        // (The hub's solid: stand on it.)
        const box = spinner.hubBox;
        w.hidden(def.x, def.z, box.max.x - box.min.x, box.max.z - box.min.z, hubHeight, def.top);
        return spinner;
    });
    return new SpinnerHazards(made);
}
