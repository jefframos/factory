// ArrowTraps.ts
//
// Slits in a wing's walls that shoot arrows straight across (library3d's KayKit arrow). Each slit glows red just before it
// fires (ARROWS.warn), fires every `period` seconds (`offset` staggers them into a wave), and its arrow flies `range`
// metres to the far wall, sticks there a moment and goes. An arrow touching the player knocks them back to the trap's
// `back` (world). Laid out in the wing's frame. LAVA_FX.arrows off: none fire.
// Each slit's line across (core's WarningBeam, LAVA_FX.arrowBeams): faint while it's safe to cross, blinking red as it's
// about to fire, solid red while the arrow flies.

import * as THREE from 'three';
import { WarningBeam } from 'core/three/traps/WarningBeam';
import { ARROWS, LAVA_FX } from './LavaConfig';
import { angleOf, directionToWorld, toLocal, type Frame, type Hazard, type HazardHit } from './Wing';

/** A slit at `at` (the wing's frame, on a wall), shooting along `direction` (+x, -x, +z or -z). */
export interface ArrowTrapDef {
    at: [number, number, number];
    direction: 'x' | '-x' | 'z' | '-z';
    range: number;
    period: number;
    offset: number;
    back: THREE.Vector3;
}

interface Trap {
    def: ArrowTrapDef;
    along: THREE.Vector3;
    slit: THREE.Mesh;
    glow: THREE.MeshStandardMaterial;
    arrow: THREE.Object3D;
    beam: WarningBeam;
    phase: number;
    /** Seconds since it fired (-1: not flying). */
    flying: number;
}

const DIRECTIONS = { x: new THREE.Vector3(1, 0, 0), '-x': new THREE.Vector3(-1, 0, 0), z: new THREE.Vector3(0, 0, 1), '-z': new THREE.Vector3(0, 0, -1) };

export class ArrowTraps implements Hazard {
    public readonly view = new THREE.Group();
    private readonly traps: Trap[] = [];
    private readonly slitGeometry = new THREE.BoxGeometry(0.5, 0.18, 0.5);
    private readonly local = new THREE.Vector2();
    private readonly tip = new THREE.Vector3();
    private readonly hit: HazardHit = { back: new THREE.Vector3(), push: new THREE.Vector3() };

    public constructor(private readonly frame: Frame, defs: readonly ArrowTrapDef[], arrowModel: THREE.Object3D) {
        this.view.name = 'ArrowTraps';
        this.view.position.set(frame.x, frame.y ?? 0, frame.z);
        this.view.rotation.y = angleOf(frame);
        // (The model is 1.2 long, its head along +Z.)
        const length = new THREE.Box3().setFromObject(arrowModel).getSize(new THREE.Vector3()).z || 1.2;
        for (const def of defs) {
            const along = DIRECTIONS[def.direction];
            const glow = new THREE.MeshStandardMaterial({ color: '#2a1410', emissive: '#ff2a10', emissiveIntensity: 0, roughness: 0.8 });
            const slit = new THREE.Mesh(this.slitGeometry, glow);
            slit.position.set(...def.at);
            // (Flat against its wall: thin across the way it shoots.)
            slit.scale.set(along.x !== 0 ? 0.12 : 1.6, 1, along.z !== 0 ? 0.12 : 1.6);
            const arrow = new THREE.Group();
            const copy = arrowModel.clone(true);
            copy.scale.setScalar(ARROWS.length / length);
            arrow.add(copy);
            arrow.rotation.y = Math.atan2(along.x, along.z);
            arrow.visible = false;
            // (The arrow's line: from the slit to where it sticks.)
            const from = new THREE.Vector3(...def.at);
            const beam = new WarningBeam(from, from.clone().addScaledVector(along, def.range));
            this.view.add(slit, arrow, beam.view);
            this.traps.push({ def, along, slit, glow, arrow, beam, phase: def.offset, flying: -1 });
        }
    }

    public update(delta: number): void {
        this.view.visible = LAVA_FX.arrows;
        if (!LAVA_FX.arrows) return;
        for (const trap of this.traps) {
            const { period, range } = trap.def;
            trap.phase += delta;
            if (trap.phase >= period) {
                trap.phase -= period;
                trap.flying = 0;
            }
            const warn = trap.phase > period - ARROWS.warn ? (trap.phase - (period - ARROWS.warn)) / ARROWS.warn : 0;
            trap.glow.emissiveIntensity = warn > 0 ? 0.6 + 1.6 * warn * (0.75 + 0.25 * Math.sin(trap.phase * 40)) : 0;
            const inFlight = trap.flying >= 0 && trap.flying * ARROWS.speed < range;
            trap.beam.view.visible = LAVA_FX.arrowBeams;
            if (inFlight) trap.beam.fire();
            else if (trap.phase > period - ARROWS.beamWarn) trap.beam.warn((trap.phase - (period - ARROWS.beamWarn)) / ARROWS.beamWarn);
            else trap.beam.safe();
            trap.beam.update(delta);
            if (trap.flying < 0) continue;
            trap.flying += delta;
            const flight = range / ARROWS.speed;
            const travelled = Math.min(range, trap.flying * ARROWS.speed);
            trap.arrow.visible = trap.flying < flight + ARROWS.stuck;
            trap.arrow.position.set(...trap.def.at).addScaledVector(trap.along, travelled - ARROWS.length / 2);
            if (!trap.arrow.visible) trap.flying = -1;
        }
    }

    public hits(feet: THREE.Vector3, height: number, radius: number): HazardHit | undefined {
        if (!LAVA_FX.arrows) return undefined;
        const at = toLocal(this.frame, feet.x, feet.z, this.local);
        for (const trap of this.traps) {
            // (Only while it flies: stuck in the wall, it's harmless.)
            if (trap.flying < 0 || trap.flying * ARROWS.speed >= trap.def.range) continue;
            for (const along of [0.5, 0, -0.5]) {
                this.tip.copy(trap.arrow.position).addScaledVector(trap.along, along * ARROWS.length);
                // (The arrows are up from the frame's floor.)
                const feetY = feet.y - (this.frame.y ?? 0);
                if (this.tip.y < feetY || this.tip.y > feetY + height) continue;
                if (Math.hypot(this.tip.x - at.x, this.tip.z - at.y) >= radius + ARROWS.reach) continue;
                // (Shoved the way the arrow flies, and up.)
                this.hit.back.copy(trap.def.back);
                directionToWorld(this.frame, trap.along.x * ARROWS.knock[0], ARROWS.knock[1], trap.along.z * ARROWS.knock[0], this.hit.push);
                return this.hit;
            }
        }
        return undefined;
    }

    public dispose(): void {
        this.slitGeometry.dispose();
        for (const trap of this.traps) { trap.glow.dispose(); trap.beam.dispose(); }
        this.view.removeFromParent();
    }
}
