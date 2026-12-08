// Launch.ts: the Launch game type's catch. On the pad: tap starts the meter, tap locks it; the windup, the treat's arc
// down the lane (further with more power, a weak tap still reaches the meadow), an egg popping up where it lands
// (its shell already shows the look and size), the egg's bounce back into its pen, the hatch. The rules decide the
// creature once, when the treat lands (Sanctuary.settleCatch); this only shows it. Taps during the flight speed it up
// (after the first catch).

import * as THREE from 'three';
import type { Creature, Refusal, Sanctuary } from '../simulator/domain/Sanctuary';
import { disposeEgg, eggMesh } from './world/Animals';
import { eggDesignFor } from './world/EggDesign';
import type { World } from './world/World';
import { EGGS_FX, HUB, LAUNCH } from './EggsConfig';

export type LaunchPhase = 'idle' | 'aim' | 'windup' | 'flight' | 'land' | 'return' | 'hatch' | 'show';

export interface LaunchHost {
    /** The player's feet and the way they face (radians about y). */
    player(): { position: THREE.Vector3; heading: number };
    /** The treat to throw now (the current treat tier's food). */
    lure(): THREE.Object3D;
    /** Turn the player to face down the lane, and play the throw. */
    windup(): void;
    refused(reason: Refusal): void;
    /** The egg landed: the creature is decided (not yet shown). */
    landed(creature: Creature, at: THREE.Vector3, perfect: boolean): void;
    /** It hatched at its pen (or the bag spot beside the pad, when it went to storage); the show begins. */
    hatched(creature: Creature, at: THREE.Vector3, isNew: boolean, placed: boolean): void;
    sound(name: 'throw' | 'land' | 'pop' | 'hatch'): void;
}

const UP = new THREE.Vector3(0, 1, 0);

function arc(from: THREE.Vector3, to: THREE.Vector3, height: number, t: number, out: THREE.Vector3): THREE.Vector3 {
    return out.lerpVectors(from, to, t).addScaledVector(UP, 4 * height * t * (1 - t));
}

export class Launch {
    public phase: LaunchPhase = 'idle';
    /** The meter, 0..1 (while aiming). */
    public meter = 0;
    private direction = 1;
    private clock = 0;
    private speed = 1;
    private attempt = 0;
    /** The last throw's meter (0..1). */
    public power = 0;
    private readonly from = new THREE.Vector3();
    private readonly to = new THREE.Vector3();
    private readonly home = new THREE.Vector3();
    private flightTime = 1;
    private height = 1;
    private lure: THREE.Object3D = new THREE.Group();
    private egg?: THREE.Group;
    private creature?: Creature;
    private isNew = false;
    private placed = false;
    private readonly sparkles: THREE.Points;
    private readonly sparkleVelocity: THREE.Vector3[] = [];
    private sparkleAge = Infinity;
    /** What the camera should follow now (undefined: the player). */
    public readonly focus = new THREE.Vector3();
    public focusing = false;

    public constructor(private readonly scene: THREE.Scene, private readonly world: World, private readonly sanctuary: Sanctuary,
        private readonly host: LaunchHost) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24 * 3), 3));
        this.sparkles = new THREE.Points(geometry, new THREE.PointsMaterial({ color: '#fff3a0', size: 0.22, transparent: true, depthWrite: false }));
        this.sparkles.visible = false;
        this.sparkles.frustumCulled = false;
        for (let i = 0; i < 24; i++) this.sparkleVelocity.push(new THREE.Vector3());
        scene.add(this.sparkles);
    }

    /** Busy from the first tap until the hatch: the player stands still meanwhile. */
    public get busy(): boolean { return this.phase !== 'idle'; }
    /** The creature on its way (not in its pen yet). */
    public get incoming(): string | undefined { return this.phase === 'land' || this.phase === 'return' || this.phase === 'hatch' ? this.creature?.id : undefined; }

    /** The big button (or Space). */
    public press(): void {
        if (this.phase === 'idle') {
            this.phase = 'aim';
            this.meter = 0;
            this.direction = 1;
            return;
        }
        if (this.phase === 'aim') {
            const begun = this.sanctuary.beginCatch();
            if (!begun.ok) {
                this.phase = 'idle';
                this.host.refused(begun.reason);
                return;
            }
            this.attempt = begun.value;
            this.power = this.meter;
            this.phase = 'windup';
            this.clock = 0;
            this.speed = 1;
            this.host.windup();
            return;
        }
        // (A tap during the show: faster, once the first egg has been seen.)
        if (this.sanctuary.save.catches > 1) this.speed = LAUNCH.skipSpeed;
    }

    /**
     * Egg Run: an egg carried into the pen (its creature already settled). It leaves the player's hands at `at` and
     * drops to `home` (the pen's middle) to hatch there: the same hatch, sound and show as a thrown one; `quick`: a
     * repeat's shorter drop, hatch and show (s).
     */
    public deliver(creature: Creature, isNew: boolean, egg: THREE.Group, at: THREE.Vector3, home?: THREE.Vector3,
        quick?: { drop: number; hatch: number; show: number }): void {
        this.timing = quick ?? { drop: LAUNCH.returnTime, hatch: LAUNCH.hatch, show: LAUNCH.show };
        if (this.egg) { this.scene.remove(this.egg); disposeEgg(this.egg); }
        this.creature = creature;
        this.isNew = isNew;
        this.placed = this.sanctuary.isPlaced(creature.id);
        this.egg = egg;
        this.eggScale = egg.scale.x;
        egg.removeFromParent();
        egg.position.copy(at);
        egg.rotation.set(0, 0, 0);
        this.scene.add(egg);
        this.speed = 1;
        this.focusing = EGGS_FX.cameraFollow;
        this.focus.copy(at);
        this.startReturn(home);
        this.to.copy(at);
    }

    /** Leaving the pad mid-aim cancels; a pause keeps it. */
    public cancelAim(): void { if (this.phase === 'aim') this.phase = 'idle'; }

    public update(delta: number): void {
        this.updateSparkles(delta);
        if (this.phase === 'idle') return;
        if (this.phase === 'aim') {
            this.meter += this.direction * delta / LAUNCH.meterSweep;
            if (this.meter >= 1) { this.meter = 1; this.direction = -1; }
            if (this.meter <= 0) { this.meter = 0; this.direction = 1; }
            return;
        }
        const dt = delta * this.speed;
        this.clock += dt;
        if (this.phase === 'windup') {
            if (this.clock < LAUNCH.windup) return;
            this.launch();
            return;
        }
        if (this.phase === 'flight') {
            const t = Math.min(1, this.clock / this.flightTime);
            arc(this.from, this.to, this.height, t, this.lure.position);
            this.lure.rotation.x += dt * 14;
            this.focus.copy(this.lure.position);
            if (t >= 1) this.land();
            return;
        }
        if (this.phase === 'land') {
            const t = Math.min(1, this.clock / LAUNCH.pop);
            if (this.egg) {
                this.egg.position.y = Math.sin(t * Math.PI) * 0.9;
                const s = t < 0.6 ? t / 0.6 * 1.15 : 1.15 - (t - 0.6) / 0.4 * 0.15;
                this.egg.scale.setScalar(this.eggScale * s);
            }
            if (this.clock >= LAUNCH.pop + 0.25) this.startReturn();
            return;
        }
        if (this.phase === 'return') {
            const t = Math.min(1, this.clock / this.timing.drop);
            if (this.egg) {
                arc(this.to, this.home, Math.max(3, this.to.distanceTo(this.home) * 0.18), t, this.egg.position);
                this.egg.rotation.x += dt * 9;
                this.focus.copy(this.egg.position);
            }
            if (t >= 1) {
                this.phase = 'hatch';
                this.clock = 0;
                if (this.egg) this.egg.rotation.set(0, 0, 0);
                this.host.sound('land');
            }
            return;
        }
        if (this.phase === 'hatch') {
            const t = this.clock / this.timing.hatch;
            if (this.egg) {
                this.egg.position.copy(this.home);
                this.egg.rotation.z = Math.sin(this.clock * 40) * 0.25 * Math.min(1, t * 2);
            }
            if (t >= 1) this.finish();
            return;
        }
        if (this.phase === 'show' && this.clock >= this.timing.show) {
            this.phase = 'idle';
            this.focusing = false;
            this.speed = 1;
        }
    }

    private eggScale = 1;
    /** This egg's way home, hatch and show (s): LAUNCH's, or shorter for an Egg Run repeat. */
    private timing = { drop: LAUNCH.returnTime, hatch: LAUNCH.hatch, show: LAUNCH.show };

    private launch(): void {
        const { position, heading } = this.host.player();
        const forward = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
        this.from.copy(position).addScaledVector(forward, 0.4).setY(position.y + 1.5);
        // (Reach: from the lane's start to near the end of the furthest open biome; the meter picks where between.)
        const open = this.world.strips.filter(s => this.sanctuary.save.unlocked.includes(s.biome.id));
        const near = HUB.lane.start + 3;
        const far = (open[open.length - 1]?.end ?? HUB.lane.start + HUB.lane.length) - 2;
        const share = LAUNCH.minReach + (1 - LAUNCH.minReach) * this.power;
        const z = near + (far - near) * share;
        this.to.set(THREE.MathUtils.clamp(this.from.x + (Math.random() - 0.5) * 6, -HUB.lane.width / 2 + 2, HUB.lane.width / 2 - 2), 0.05, z);
        this.flightTime = LAUNCH.flightBase + this.from.distanceTo(this.to) * LAUNCH.flightPerMetre;
        this.height = Math.max(2, this.from.distanceTo(this.to) * LAUNCH.arcHeight);
        this.scene.remove(this.lure);
        this.lure = this.host.lure();
        this.lure.position.copy(this.from);
        this.scene.add(this.lure);
        this.phase = 'flight';
        this.timing = { drop: LAUNCH.returnTime, hatch: LAUNCH.hatch, show: LAUNCH.show };
        this.clock = 0;
        this.focusing = EGGS_FX.cameraFollow;
        this.focus.copy(this.from);
        this.host.sound('throw');
    }

    private land(): void {
        this.scene.remove(this.lure);
        const strip = this.world.stripAt(this.to.z);
        const perfect = this.power >= LAUNCH.perfect;
        const quality = perfect ? 1 : this.power * 0.8;
        const known = new Set(this.sanctuary.save.discovered);
        const result = this.sanctuary.settleCatch(this.attempt, strip.biome.id, quality);
        if (!result.ok) { this.reset(); return; }
        const creature = result.value;
        this.creature = creature;
        this.placed = this.sanctuary.isPlaced(creature.id);
        this.isNew = !known.has(creature.species);
        this.egg = eggMesh(creature.appearance, creature.size, eggDesignFor(this.sanctuary.balance, creature.species));
        this.eggScale = this.egg.scale.x;
        this.egg.position.copy(this.to).setY(0);
        this.scene.add(this.egg);
        if (EGGS_FX.eggSparkle && creature.appearance !== 'normal') this.burst(this.to, '#fff3a0');
        this.phase = 'land';
        this.clock = 0;
        this.host.sound('pop');
        this.host.landed(creature, this.to.clone(), perfect);
    }

    private startReturn(home?: THREE.Vector3): void {
        const index = this.creature ? this.sanctuary.save.placed.indexOf(this.creature.id) : -1;
        this.home.copy(home ?? (index >= 0 ? this.world.penCentre(index) : this.world.bagSpot)).setY(0);
        if (this.egg) this.to.copy(this.egg.position);
        this.phase = 'return';
        this.clock = 0;
    }

    private finish(): void {
        const creature = this.creature;
        if (this.egg) { this.scene.remove(this.egg); disposeEgg(this.egg); this.egg = undefined; }
        if (EGGS_FX.hatchBurst) this.burst(this.home, '#ffffff');
        // (The show: the camera stays on the new animal a moment; then idle.)
        this.phase = 'show';
        this.clock = 0;
        this.speed = 1;
        this.focus.copy(this.home).setY(0.5);
        if (creature) {
            this.host.sound('hatch');
            this.host.hatched(creature, this.home.clone(), this.isNew, this.placed);
        }
        this.creature = undefined;
    }

    private reset(): void {
        this.scene.remove(this.lure);
        this.phase = 'idle';
        this.focusing = false;
        this.speed = 1;
    }

    // ---- sparkles: a small burst of points ----

    private burst(at: THREE.Vector3, color: string): void {
        (this.sparkles.material as THREE.PointsMaterial).color.set(color);
        const positions = this.sparkles.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < this.sparkleVelocity.length; i++) {
            positions.setXYZ(i, at.x, at.y + 0.5, at.z);
            this.sparkleVelocity[i].set((Math.random() - 0.5) * 5, 2 + Math.random() * 4, (Math.random() - 0.5) * 5);
        }
        positions.needsUpdate = true;
        this.sparkleAge = 0;
        this.sparkles.visible = true;
    }

    private updateSparkles(delta: number): void {
        if (this.sparkleAge === Infinity) return;
        this.sparkleAge += delta;
        const positions = this.sparkles.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < this.sparkleVelocity.length; i++) {
            const v = this.sparkleVelocity[i];
            v.y -= 9 * delta;
            positions.setXYZ(i, positions.getX(i) + v.x * delta, Math.max(0.05, positions.getY(i) + v.y * delta), positions.getZ(i) + v.z * delta);
        }
        positions.needsUpdate = true;
        (this.sparkles.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - this.sparkleAge / 0.9);
        if (this.sparkleAge > 0.9) { this.sparkles.visible = false; this.sparkleAge = Infinity; }
    }

    public dispose(): void {
        if (this.egg) disposeEgg(this.egg);
        this.scene.remove(this.lure, this.sparkles);
    }
}
