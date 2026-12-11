import * as THREE from 'three';
import type { CharacterInstance } from '../packs/types';
import { disposeObject } from '../packs/runtime';
import { FreeController } from './FreeController';
import { PhysicsWorld, type Collider } from './Physics';
import { MeshCollision } from './MeshCollision';
import { pathSurface } from './PathSurface';
import { BoulderSpawner } from './BoulderSpawner';
import { Ragdoll } from './Ragdoll';
import type { Trap } from 'core/three/traps/Trap';
import { COURSE_DEFAULTS, courseLayout, courseProgress, type CourseLayout } from '../level/CourseShape';
import type { LevelCourse } from '../level/LevelTypes';

/** A timed trap on the course (core/three/traps): a touch ragdolls you (as a boulder does), then puts you back at `back`
 * (facing `heading`), not the course's start. `knock`: the shove (across, up; m/s). `fling`: no ragdoll, no going back:
 * just thrown (the controller's launch: a spinner's bar). */
export interface CourseTrap { trap: Trap; back: THREE.Vector3; heading?: number; knock?: readonly [number, number]; fling?: boolean }

export interface BoulderCourseHost {
    /** Put back at a spot (the game's respawn: dropped in); none: a plain teleport. */
    place?(position: THREE.Vector3, heading: number): void;
    scene: THREE.Scene;
    physics: PhysicsWorld;
    controller: FreeController;
    character(): CharacterInstance | undefined;
    trophy(): Promise<void>;
    trophies(): number;
    status(message: string): void;
    report(error: unknown): void;
    interrupted(): void;
    respawned(): void;
    /** The course (the level's: its path, width, summit, boulders). */
    course: LevelCourse;
}

export const BOULDER_COURSE = {
    ragdollSeconds: 2.2,
    immunitySeconds: 1.5,
    /** After a throw (a spinner): no other hit for this long. */
    flingImmunity: 0.6,
};

/** A boulder course from the level's `course` (its path: level/CourseShape works out the rest); mesh walking, spawner
 * and ragdoll are independent reusable modules. Its signs are the level's own. */
export class BoulderCourse {
    public readonly view = new THREE.Group();
    public readonly surfaces = new MeshCollision();
    public readonly path: THREE.CatmullRomCurve3;
    /** Where you start (the foot), the trophy, the portal; which way the foot faces. */
    public readonly start: THREE.Vector3;
    public readonly trophyAt: THREE.Vector3;
    public readonly portalAt: THREE.Vector3;
    private readonly layout: CourseLayout;
    public readonly spawner: BoulderSpawner;
    public won = false;
    private readonly colliders: Collider[] = [];
    private readonly trophyMesh = new THREE.Group();
    private readonly portalMesh: THREE.Mesh;
    private ragdoll?: { body: Ragdoll; character: CharacterInstance; remaining: number };
    private immunity = 0;
    private readonly traps: CourseTrap[] = [];
    /** The trap that knocked you out (the ragdoll's): back to its spot after. */
    private trapHit?: CourseTrap;
    private awarding = false;
    private trophyContact = false;
    private disposed = false;
    private clock = 0;
    private run = 0;
    private readonly previous = new THREE.Vector3();
    private readonly previousSurfaces?: MeshCollision;

    public constructor(private readonly host: BoulderCourseHost) {
        this.view.name = 'BoulderCourse';
        const course = host.course;
        this.path = new THREE.CatmullRomCurve3(course.path.map(({ x, y, z }) => new THREE.Vector3(x, y, z)), false, 'centripetal');
        const layout = this.layout = courseLayout(course);
        this.start = new THREE.Vector3(...layout.start);
        this.trophyAt = new THREE.Vector3(...layout.trophy);
        this.portalAt = new THREE.Vector3(...layout.portal);
        host.scene.add(this.view);
        const ramp = new THREE.Mesh(pathSurface(this.path, { width: course.width, segments: 100 }),
            new THREE.MeshStandardMaterial({ color: '#b78459', roughness: 0.9, side: THREE.DoubleSide }));
        ramp.name = 'WalkablePathRamp';
        ramp.receiveShadow = true;
        this.view.add(ramp);
        this.surfaces.add(ramp);
        this.previousSurfaces = host.controller.surfaces;
        if (this.previousSurfaces) for (const mesh of this.previousSurfaces.meshes) this.surfaces.add(mesh);
        host.controller.surfaces = this.surfaces;
        this.box(new THREE.Vector3(...layout.summit.center), new THREE.Vector3(...layout.summit.size), '#6f9e89');
        for (const side of [-1, 1]) {
            const edge = this.path.getSpacedPoints(90).map((point, index) => {
                const tangent = this.path.getTangentAt(index / 90);
                return point.clone().addScaledVector(new THREE.Vector3(tangent.z, 0, -tangent.x).normalize(), side * course.width / 2).add(new THREE.Vector3(0, -0.08, 0));
            });
            const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 90, 0.1, 6, false),
                new THREE.MeshStandardMaterial({ color: '#ffe099' }));
            this.view.add(rail);
        }
        for (let index = 1; index < 9; index++) {
            const t = index / 9;
            const point = this.path.getPointAt(t), tangent = this.path.getTangentAt(t);
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(course.width - 0.3, 0.025, 0.13), new THREE.MeshStandardMaterial({ color: index % 2 ? '#f5cb86' : '#9a704e' }));
            stripe.position.copy(point).y += 0.018;
            stripe.rotation.y = Math.atan2(tangent.x, tangent.z);
            stripe.rotation.x = -Math.asin(tangent.y);
            this.view.add(stripe);
        }
        const downhill = new THREE.CatmullRomCurve3(this.path.points.slice().reverse().map(point => point.clone()), false, 'centripetal');
        this.spawner = new BoulderSpawner({
            path: downhill, lanes: [-0.3, 0, 0.3, 0, -0.3, 0.3].map(lane => lane * course.width), interval: (course.boulders ?? COURSE_DEFAULTS.boulders).interval,
            radius: 0.85, initialSpeed: 2.8, maxSpeed: 10, maxAlive: (course.boulders ?? COURSE_DEFAULTS.boulders).max,
        });
        this.view.add(this.spawner.view);
        const gate = layout.arch;
        for (const post of gate.posts) this.box(new THREE.Vector3(...post), new THREE.Vector3(0.5, 3, 0.5), '#6b7282');
        const arch = new THREE.Mesh(new THREE.BoxGeometry(gate.span, 0.55, 0.7), new THREE.MeshStandardMaterial({ color: '#e38a4c' }));
        arch.position.set(...gate.beam);
        arch.rotation.y = Math.atan2(layout.along[0], layout.along[1]);
        this.view.add(arch);
        this.buildTrophy();
        const portalMaterial = new THREE.MeshStandardMaterial({ color: '#68dbef', emissive: '#268ebf', emissiveIntensity: 1 });
        this.portalMesh = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 12, 40), portalMaterial);
        this.portalMesh.position.copy(this.portalAt).y += 1.25;
        this.portalMesh.rotation.y = Math.atan2(layout.along[0], layout.along[1]);
        this.view.add(this.portalMesh);
        const portalPad = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 0.15, 32), portalMaterial);
        portalPad.position.copy(this.portalAt).y += 0.075;
        this.view.add(portalPad);
        this.previous.copy(host.controller.position);
    }

    public get knockedOut(): boolean { return !!this.ragdoll; }
    public get progress(): number {
        const p = this.host.controller.position;
        return courseProgress(this.host.course, p.x, p.z);
    }
    /** On or by the course (its ramp or summit): its prompts show. */
    private get near(): boolean {
        const p = this.host.controller.position;
        const reach = this.host.course.width;
        for (let i = 0; i <= 40; i++) {
            const point = this.path.getPointAt(i / 40);
            if (Math.hypot(point.x - p.x, point.z - p.z) < reach) return true;
        }
        return p.distanceTo(this.trophyAt) < 8;
    }
    public get prompt(): string {
        if (this.knockedOut) return 'Ouch! Returning to the start...';
        const position = this.host.controller.position;
        if (!this.near) return '';
        if (this.awarding) return 'Saving your trophy...';
        if (this.won) return 'Trophy collected! Walk into the blue return portal.';
        return this.progress < 1 ? 'Reach the top! Dodge the rolling boulders.' : 'Step onto the golden trophy platform!';
    }
    private box(center: THREE.Vector3, size: THREE.Vector3, color: string): void {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
        mesh.position.copy(center);
        mesh.castShadow = mesh.receiveShadow = true;
        this.view.add(mesh);
        const half = size.clone().multiplyScalar(0.5);
        this.colliders.push(this.host.physics.addStatic(center.clone().sub(half), center.clone().add(half), false));
    }
    private buildTrophy(): void {
        const gold = new THREE.MeshStandardMaterial({ color: '#ffd250', metalness: 0.55, roughness: 0.3 });
        const cup = new THREE.Mesh(new THREE.LatheGeometry([
            new THREE.Vector2(0.12, 0), new THREE.Vector2(0.22, 0.1), new THREE.Vector2(0.48, 0.45), new THREE.Vector2(0.5, 0.7),
        ], 24), gold);
        cup.position.y = 0.6;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.45, 16), gold);
        stem.position.y = 0.42;
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.55), gold);
        base.position.y = 0.12;
        this.trophyMesh.add(cup, stem, base);
        for (const sign of [-1, 1]) {
            const handle = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.065, 8, 20), gold);
            handle.position.set(sign * 0.46, 1.05, 0);
            this.trophyMesh.add(handle);
        }
        this.trophyMesh.position.copy(this.trophyAt).y += 0.5;
        this.view.add(this.trophyMesh);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.65, 0.18, 32), new THREE.MeshStandardMaterial({ color: '#eac15e' }));
        pad.position.copy(this.trophyAt).y += 0.08;
        this.view.add(pad);
    }
    public step(delta: number): void {
        this.clock += delta;
        this.immunity = Math.max(0, this.immunity - delta);
        const controller = this.host.controller, character = this.host.character();
        if (this.ragdoll && character !== this.ragdoll.character) this.respawn();
        const impulse = this.spawner.step(delta, !this.ragdoll && !this.immunity ? {
            position: controller.position, previous: this.previous, height: controller.height, radius: controller.settings.bodyRadius,
        } : undefined);
        let hit = impulse;
        for (const entry of this.traps) {
            entry.trap.update(delta);
            if (hit || this.ragdoll || this.immunity) continue;
            const push = entry.trap.touch(controller.position, controller.height, controller.settings.bodyRadius);
            if (!push) continue;
            const [across, up] = entry.knock ?? [7, 4];
            const flat = Math.hypot(push.x, push.z) || 1;
            const thrown = new THREE.Vector3(push.x / flat * across, up, push.z / flat * across);
            if (entry.fling) {
                // (Thrown, still playing: a moment's grace so the same sweep doesn't throw again.)
                controller.launch(thrown);
                this.immunity = BOULDER_COURSE.flingImmunity;
                continue;
            }
            hit = thrown;
            this.trapHit = entry;
        }
        if (hit && !character) this.trapHit = undefined;
        if (hit && character) {
            this.host.interrupted();
            character.cancelAction();
            character.setHold({ kind: 'none' });
            this.ragdoll = { body: new Ragdoll(character.root, hit, (x, z, y) => this.ground(x, z, y)),
                character, remaining: BOULDER_COURSE.ragdollSeconds };
            this.host.status(this.trapHit ? 'Trap hit! Ragdoll... then back before it.' : 'Boulder hit! Ragdoll... then back to the start.');
        }
        if (this.ragdoll) {
            this.ragdoll.body.step(delta);
            this.ragdoll.remaining -= delta;
            if (this.ragdoll.remaining <= 0) this.respawn();
        } else {
            if (controller.position.y < -8) this.respawn();
            const trophyContact = controller.grounded && controller.position.distanceTo(this.trophyAt) < 1.65;
            if (trophyContact && !this.trophyContact && !this.won && !this.awarding) void this.award();
            this.trophyContact = trophyContact;
            if (controller.grounded && controller.position.distanceTo(this.portalAt) < 1.2) {
                this.respawn();
                this.host.status('Teleported to the beginning. Ready for another climb!');
            }
        }
        this.previous.copy(controller.position);
        this.trophyMesh.rotation.y += delta * 0.8;
        this.trophyMesh.position.y = this.trophyAt.y + 0.55 + Math.sin(this.clock * 2) * 0.12;
        this.trophyMesh.visible = !this.won;
        this.portalMesh.rotation.z += delta * 0.45;
    }
    private ground(x: number, z: number, maxY: number): number {
        let height = this.surfaces.ground(x, z, maxY);
        for (const box of this.host.physics.colliders()) if (x >= box.min.x && x <= box.max.x && z >= box.min.z && z <= box.max.z && box.max.y <= maxY) height = Math.max(height, box.max.y);
        return height;
    }
    private async award(): Promise<void> {
        this.awarding = true;
        const run = this.run;
        try {
            await this.host.trophy();
            if (this.disposed) return;
            if (run === this.run) this.won = true;
            this.host.status(`Trophy earned! Total: ${this.host.trophies()}. The blue portal returns to the start.`);
        } catch (error) {
            if (!this.disposed) this.host.status('Trophy could not be saved. Step off the gold pad and back on to retry.');
            this.host.report(error);
        } finally { this.awarding = false; }
    }
    public render(): void { this.ragdoll?.body.render(); }
    /** Knocked out: where the camera looks (the ragdoll's). */
    public ragdollFocus(out: THREE.Vector3): THREE.Vector3 | undefined { return this.ragdoll?.body.focus(out); }
    private place(position: THREE.Vector3, heading: number): void {
        if (this.host.place) this.host.place(position, heading);
        else this.host.controller.teleport(position, heading);
    }
    /** The player was moved by the game (a teleport): no boulder sweep from where they were. */
    public teleported(): void { this.previous.copy(this.host.controller.position); }
    public cancelRagdoll(): void { this.ragdoll?.body.restore(); this.ragdoll = undefined; }
    /** Traps (their views go in the course's): updated each step, a touch knocks you out. */
    public addTraps(traps: readonly CourseTrap[]): void {
        for (const entry of traps) {
            this.traps.push(entry);
            this.view.add(entry.trap.view);
        }
    }

    public respawn(): void {
        this.cancelRagdoll();
        this.host.interrupted();
        // (Knocked out by a trap: back before it, the course as it was.)
        const trap = this.trapHit;
        this.trapHit = undefined;
        if (trap) {
            this.place(trap.back, trap.heading ?? 0);
            this.previous.copy(trap.back);
            this.immunity = BOULDER_COURSE.immunitySeconds;
            this.host.respawned();
            return;
        }
        this.place(this.start, this.layout.heading);
        this.previous.copy(this.start);
        this.immunity = BOULDER_COURSE.immunitySeconds;
        this.run++;
        this.won = false;
        this.trophyContact = false;
        this.host.respawned();
    }
    public dispose(): void {
        this.disposed = true;
        this.cancelRagdoll();
        this.spawner.dispose();
        for (const entry of this.traps) entry.trap.dispose();
        this.host.controller.surfaces = this.previousSurfaces;
        for (const collider of this.colliders) {
            const index = this.host.physics.statics.indexOf(collider);
            if (index >= 0) this.host.physics.statics.splice(index, 1);
        }
        this.view.traverse(object => {
            if (object instanceof THREE.Sprite) {
                object.material.map?.dispose();
                object.material.dispose();
            }
        });
        disposeObject(this.view);
        this.view.removeFromParent();
    }
}
