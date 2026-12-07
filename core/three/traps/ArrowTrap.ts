// ArrowTrap.ts
//
// A slit that shoots an arrow straight across (a Trap), every `period` seconds, its line shown by a WarningBeam: green
// while it's safe to cross, blinking red as it's about to fire (`beamWarn` before), solid red while the arrow flies. The
// slit glows red just before too (`warn`). The arrow flies `range` metres, sticks a moment (harmless) and goes. Its own
// arrow (a shaft, a head, fletching) unless a model's given (its head along +z, any size: scaled to `length`).
//
//   const trap = new ArrowTrap({ range: 10, period: 4 }).place(slit, direction);   // slit: on the wall; direction: flat
//   scene.add(trap.view); ... trap.update(delta); trap.touch(feet, height, radius);
//   trap.onFire = () => ...;                                                      // a twang

import * as THREE from 'three';
import { cycleTime, type Trap } from './Trap';
import { WarningBeam } from './WarningBeam';

export interface ArrowTrapOptions {
    /** How far it flies (m), how fast (m/s). */
    range?: number;
    speed?: number;
    /** Seconds between shots; where in that it starts (0 to 1: stagger them; all the same: they fire together). */
    period?: number;
    phase?: number;
    /** How long before firing the slit glows, and the line blinks (s). */
    warn?: number;
    beamWarn?: number;
    /** The arrow's length (m), how long it stays stuck after (s), how near its shaft hits (m). */
    length?: number;
    stuck?: number;
    reach?: number;
    /** No line (just the slit and arrows). */
    beam?: boolean;
    /** The arrow (its head along +z); none: a made one. */
    model?: THREE.Object3D;
}

export const ARROW_TRAP_DEFAULTS: Required<Omit<ArrowTrapOptions, 'model'>> = {
    range: 10, speed: 11, period: 4, phase: 0, warn: 0.6, beamWarn: 1.2, length: 1, stuck: 0.5, reach: 0.18, beam: true,
};

export class ArrowTrap implements Trap {
    public readonly view = new THREE.Group();
    /** It fired (each shot). */
    public onFire?: () => void;
    private readonly options: Required<Omit<ArrowTrapOptions, 'model'>>;
    private readonly slit: THREE.Mesh;
    private readonly glow: THREE.MeshStandardMaterial;
    /** Flies along +x (the trap's own space), its middle at x. */
    private readonly arrow = new THREE.Group();
    private readonly beam?: WarningBeam;
    private readonly disposables: { dispose(): void }[] = [];
    private clock = 0;
    private last = 0;
    /** Seconds since it fired (-1: not flying). */
    private flying = -1;
    private readonly local = new THREE.Vector3();
    private readonly push = new THREE.Vector3();

    public constructor(options: ArrowTrapOptions = {}) {
        this.options = { ...ARROW_TRAP_DEFAULTS, ...options };
        const { range, beam } = this.options;
        this.view.name = 'ArrowTrap';
        // (The slit: a dark plate on the wall, across the way it shoots; it glows before a shot.)
        const slitGeometry = new THREE.BoxGeometry(0.08, 0.2, 0.8);
        this.glow = new THREE.MeshStandardMaterial({ color: '#2a1410', emissive: '#ff2a10', emissiveIntensity: 0, roughness: 0.8 });
        this.slit = new THREE.Mesh(slitGeometry, this.glow);
        this.disposables.push(slitGeometry, this.glow);
        const art = options.model ? this.fitted(options.model) : this.made();
        // (Its head along +z turned to +x.)
        art.rotation.y = Math.PI / 2;
        this.arrow.add(art);
        this.arrow.visible = false;
        this.view.add(this.slit, this.arrow);
        if (beam) {
            this.beam = new WarningBeam(new THREE.Vector3(0, 0, 0), new THREE.Vector3(range, 0, 0));
            this.view.add(this.beam.view);
        }
    }

    /** The slit at `at` (world), shooting along `direction` (flat, world). */
    public place(at: THREE.Vector3, direction: THREE.Vector3): this {
        this.view.position.copy(at);
        this.view.rotation.y = Math.atan2(-direction.z, direction.x);
        this.view.updateMatrixWorld(true);
        return this;
    }

    public update(delta: number): void {
        const { period, phase, warn, beamWarn, range, speed, length, stuck } = this.options;
        this.clock += delta;
        const t = cycleTime(this.clock, period, phase);
        // (Round to the start of the cycle: a shot.)
        if (t < this.last) {
            this.flying = 0;
            this.onFire?.();
        }
        this.last = t;
        const glow = t > period - warn ? (t - (period - warn)) / warn : 0;
        this.glow.emissiveIntensity = glow > 0 ? 0.6 + 1.6 * glow * (0.75 + 0.25 * Math.sin(t * 40)) : 0;
        const inFlight = this.flying >= 0 && this.flying * speed < range;
        if (this.beam) {
            if (inFlight) this.beam.fire();
            else if (t > period - beamWarn) this.beam.warn((t - (period - beamWarn)) / beamWarn);
            else this.beam.safe();
            this.beam.update(delta);
        }
        if (this.flying < 0) return;
        this.flying += delta;
        const travelled = Math.min(range, this.flying * speed);
        this.arrow.visible = this.flying < range / speed + stuck;
        this.arrow.position.set(travelled - length / 2, 0, 0);
        if (!this.arrow.visible) this.flying = -1;
    }

    public touch(feet: THREE.Vector3, height: number, radius: number): THREE.Vector3 | undefined {
        const { range, speed, length, reach } = this.options;
        // (Only while it flies: stuck, it's harmless.)
        if (this.flying < 0 || this.flying * speed >= range) return undefined;
        this.local.copy(feet);
        this.view.worldToLocal(this.local);
        // (The arrow at height 0 in its own space: the body's span must hold it.)
        if (this.local.y > 0 || this.local.y + height < 0) return undefined;
        const from = this.arrow.position.x - length / 2, to = this.arrow.position.x + length / 2;
        const along = THREE.MathUtils.clamp(this.local.x, from, to);
        if (Math.hypot(this.local.x - along, this.local.z) >= radius + reach) return undefined;
        // (Shoved the way it flies, and up a little.)
        this.push.set(1, 0, 0).applyQuaternion(this.view.quaternion).setY(0).normalize();
        this.push.y = 0.4;
        return this.push.normalize();
    }

    public dispose(): void {
        for (const item of this.disposables) item.dispose();
        this.beam?.dispose();
        this.view.removeFromParent();
    }

    /** A model scaled to `length` long (along z), centred. */
    private fitted(model: THREE.Object3D): THREE.Object3D {
        const copy = model.clone(true);
        const size = new THREE.Box3().setFromObject(copy).getSize(new THREE.Vector3());
        copy.scale.setScalar(this.options.length / Math.max(1e-3, size.z));
        return copy;
    }

    /** A made arrow along z, `length` long, centred: a wooden shaft, a steel head, red fletching. */
    private made(): THREE.Object3D {
        const { length } = this.options;
        const group = new THREE.Group();
        const shaftGeometry = new THREE.CylinderGeometry(0.025, 0.025, length * 0.8, 6).rotateX(Math.PI / 2).translate(0, 0, -length * 0.05);
        const headGeometry = new THREE.ConeGeometry(0.07, length * 0.2, 8).rotateX(Math.PI / 2).translate(0, 0, length * 0.4);
        const finGeometry = new THREE.BoxGeometry(0.01, 0.14, length * 0.18).translate(0, 0, -length * 0.38);
        const wood = new THREE.MeshStandardMaterial({ color: '#a8743f', roughness: 0.8 });
        const steel = new THREE.MeshStandardMaterial({ color: '#c9ced6', roughness: 0.35, metalness: 0.8 });
        const fins = new THREE.MeshStandardMaterial({ color: '#e0453a', roughness: 0.7 });
        group.add(new THREE.Mesh(shaftGeometry, wood), new THREE.Mesh(headGeometry, steel));
        for (const turn of [0, Math.PI / 2]) {
            const fin = new THREE.Mesh(finGeometry, fins);
            fin.rotation.z = turn;
            group.add(fin);
        }
        this.disposables.push(shaftGeometry, headGeometry, finGeometry, wood, steel, fins);
        return group;
    }
}
