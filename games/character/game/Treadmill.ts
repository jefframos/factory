// Treadmill.ts: running on the spot (from Eggs' training treadmill). The machine: a dark base, a belt whose stripes run
// back under the runner, red side rails, metal uprights, handles and a console at the front (+z: the runner faces +z).
// Stop on the belt and it takes over: the player leaves the physics (no falling, no ground checks), is drawn on the
// belt's middle running in place, and every `step` seconds is a rep. A push on the stick or a jump steps off, and the
// physics carries on from the belt.
//
//   const mill = new Treadmill(physics, x, z); scene.add(mill.view);
//   if (mill.fixedUpdate(delta, controller, stick)) skip controller.step;   // each fixed step
//   mill.update(delta);  if (mill.running) draw the character at mill.spot, running;   // each frame

import * as THREE from 'three';
import type { FreeController } from './FreeController';
import type { PhysicsWorld } from './Physics';

export const TREADMILL = {
    /** The belt: its height (the runner stands on it), width, length (m). */
    top: 0.27, width: 1.0, length: 2.7,
    /** Standing still this long (s) on the belt starts the run; a push this strong on the stick steps off. */
    settle: 0.25, leave: 0.3,
    /** A rep every `step` seconds; the belt's speed (m/s); how fast the runner slides onto its middle. */
    step: 0.5, belt: 3.2, centre: 10,
};

const matte = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra });

/** The machine's mesh, its middle at 0 (the belt along z, the console at +z); `belt`: the texture to scroll. */
export function treadmillMesh(): { group: THREE.Group; belt: THREE.Texture } {
    const group = new THREE.Group();
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas is unavailable for the treadmill belt');
    context.fillStyle = '#25282f';
    context.fillRect(0, 0, 32, 64);
    context.fillStyle = '#4b505c';
    context.fillRect(0, 0, 32, 10);
    const belt = new THREE.CanvasTexture(canvas);
    belt.colorSpace = THREE.SRGBColorSpace;
    belt.wrapS = belt.wrapT = THREE.RepeatWrapping;
    belt.repeat.set(1, 7);
    const { top, width, length } = TREADMILL;
    const frame = matte('#e04b3f'), dark = matte('#3b3f4a'), metal = matte('#c9ced6', { metalness: 0.4, roughness: 0.45 });
    const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        mesh.position.set(x, y, z);
        group.add(mesh);
        return mesh;
    };
    box(1.3, 0.22, 2.9, dark, 0, 0.11, 0);
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: belt, roughness: 0.9 }));
    surface.position.y = top - 0.04;
    group.add(surface);
    for (const x of [-0.6, 0.6]) {
        box(0.14, 0.12, 2.9, frame, x, 0.26, 0);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.25, 8), metal);
        post.position.set(x * 0.92, 0.85, 1.32);
        group.add(post);
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8).rotateX(Math.PI / 2), metal);
        handle.position.set(x * 0.92, 1.05, 1.0);
        group.add(handle);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 8).rotateZ(Math.PI / 2), metal);
    bar.position.set(0, 1.42, 1.32);
    group.add(bar);
    const console = box(0.95, 0.4, 0.12, frame, 0, 1.6, 1.36);
    console.rotation.x = -0.35;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.22), new THREE.MeshBasicMaterial({ color: '#7fd3ff' }));
    screen.position.set(0, 0, -0.065);
    screen.rotation.y = Math.PI;
    console.add(screen);
    group.traverse(o => { o.castShadow = true; o.receiveShadow = true; });
    return { group, belt };
}

export class Treadmill {
    public readonly view: THREE.Group;
    /** Where the runner is drawn (it slides onto the belt's middle). */
    public readonly spot = new THREE.Vector3();
    /** Reps run this visit on the belt, and in all. */
    public reps = 0;
    public totalReps = 0;
    /** A rep done (a sound, a reward). */
    public onRep?: (reps: number) => void;
    /** The belt's stripes move (a debug switch). */
    public animated = true;
    private readonly belt: THREE.Texture;
    private readonly middle: THREE.Vector3;
    private still = 0;
    private clock = 0;
    private on = false;

    public constructor(physics: PhysicsWorld, x: number, z: number) {
        const { group, belt } = treadmillMesh();
        this.view = group;
        this.belt = belt;
        group.position.set(x, 0, z);
        this.middle = new THREE.Vector3(x, TREADMILL.top, z);
        // (The base you stand on; the rails and the console's posts can't be walked through.)
        physics.addStatic(new THREE.Vector3(x - 0.65, 0, z - 1.45), new THREE.Vector3(x + 0.65, TREADMILL.top, z + 1.45), false);
        physics.addStatic(new THREE.Vector3(x - 0.65, 0, z + 1.25), new THREE.Vector3(x + 0.65, 1.8, z + 1.45), false);
    }

    /** On it: the run's on. */
    public get running(): boolean { return this.on; }

    /** Standing on the belt (its top, within its sides). */
    public onBelt(p: THREE.Vector3): boolean {
        return Math.abs(p.x - this.middle.x) < TREADMILL.width / 2 + 0.1 && Math.abs(p.z - this.middle.z) < TREADMILL.length / 2
            && Math.abs(p.y - TREADMILL.top) < 0.12;
    }

    /**
     * Each fixed step, before the controller's: true while running (skip controller.step). `stick`: the move input's
     * strength (0 to 1); a jump (held) steps off with a jump.
     */
    public fixedUpdate(delta: number, controller: FreeController, stick: number): boolean {
        if (this.on) {
            if (stick > TREADMILL.leave || controller.holdingJump) { this.stepOff(controller, controller.holdingJump); return false; }
            this.clock += delta;
            if (this.clock >= TREADMILL.step) {
                this.clock -= TREADMILL.step;
                this.reps++;
                this.totalReps++;
                this.onRep?.(this.reps);
            }
            return true;
        }
        const standing = controller.mode === 'ground' && controller.grounded && stick < 0.05 && this.onBelt(controller.position);
        this.still = standing ? this.still + delta : 0;
        if (this.still >= TREADMILL.settle) {
            this.on = true;
            this.reps = 0;
            this.clock = 0;
            this.spot.copy(controller.position);
        }
        return this.on;
    }

    /** Off the belt: the physics carries on from its middle (`jump`: with a jump). */
    public stepOff(controller: FreeController, jump = false): void {
        if (!this.on) return;
        this.on = false;
        this.still = 0;
        controller.teleport(this.spot.clone().setY(TREADMILL.top + 0.01), 0);
        if (jump) controller.jump();
    }

    /** Each frame: the runner slides onto the middle; the belt runs under them. */
    public update(delta: number): void {
        if (this.on) this.spot.lerp(this.middle, 1 - Math.exp(-delta * TREADMILL.centre));
        if (this.on && this.animated) this.belt.offset.y = (this.belt.offset.y - delta * TREADMILL.belt * 7 / TREADMILL.length) % 1;
    }

    public dispose(): void {
        this.view.removeFromParent();
        this.view.traverse(o => {
            if (!(o instanceof THREE.Mesh)) return;
            o.geometry.dispose();
            const material = o.material as THREE.MeshStandardMaterial;
            material.map?.dispose();
            material.dispose();
        });
    }
}
