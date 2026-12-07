// Pendulum.ts
//
// A swinging blade on a rod (a Trap): hung from a pivot, swinging to and fro across a way, so a body has to time its run
// or jump past it. The blade's an axe (assets/axe.glb: the wall game's dungeon axe, upside down, its head at the bottom)
// once loaded, or any model given; the touch test is its head (a disc in the swing's plane), so it works before.
//
//   const axe = await loadAxe();
//   const pendulum = new Pendulum({ length: 4, amplitude: 1, period: 2.4, blade: axe }).place(pivot, along);
//   scene.add(pendulum.view); ... pendulum.update(delta); pendulum.touch(feet, height, radius);
//
// `along`: the way the blade swings (flat, world); the head sweeps `length * sin(amplitude)` out to each side.

import * as THREE from 'three';
import { createGLTFLoader } from '../GLTFLoaders';
import axeUrl from '../assets/axe.glb?url';
import { cycleTime, type Trap } from './Trap';

export interface PendulumOptions {
    /** Pivot to the head's middle (m). */
    length?: number;
    /** Widest swing each way (radians). */
    amplitude?: number;
    /** A full swing there and back (s). */
    period?: number;
    /** Where in the swing it starts (0 to 1): stagger a row of them. */
    phase?: number;
    /** The blade (the axe, from loadAxe()); none: set later (setBlade) or just the rod. */
    blade?: THREE.Object3D;
    /** The blade's height (m); the head's reach round its middle (the touch), half its thickness (both: from the size,
     * unless given). */
    bladeSize?: number;
    headRadius?: number;
    headThickness?: number;
    /** The rod's radius and colour; the mount's colour. */
    rodRadius?: number;
    rodColor?: THREE.ColorRepresentation;
    mountColor?: THREE.ColorRepresentation;
    /** A fixed bar from the pivot up this far (m; to the ceiling): 0, none. */
    hang?: number;
}

/** The head, as shares of the blade's height: its reach round its middle and half its thickness (the axe's head is about
 * 0.7 of it across), and where its middle is up from the blade's bottom (the axe's head: its bottom 30%). */
export const PENDULUM_HEAD = { radius: 0.36, thickness: 0.1, middle: 0.15 };

export const PENDULUM_DEFAULTS: Required<Omit<PendulumOptions, 'blade' | 'headRadius' | 'headThickness'>> & Pick<PendulumOptions, 'headRadius' | 'headThickness'> = {
    length: 4, amplitude: 1, period: 2.4, phase: 0, bladeSize: 3,
    rodRadius: 0.06, rodColor: '#6f6a66', mountColor: '#3b3532', hang: 0,
};

let axe: Promise<THREE.Object3D> | undefined;
/** The axe (loaded once): Pendulum clones it. */
export function loadAxe(): Promise<THREE.Object3D> {
    axe ??= createGLTFLoader().loadAsync(axeUrl).then(gltf => gltf.scene);
    return axe;
}

export class Pendulum implements Trap {
    public readonly view = new THREE.Group();
    /** Swings about its z (the blade moves along its x). */
    private readonly arm = new THREE.Group();
    private readonly options: Required<Omit<PendulumOptions, 'blade'>>;
    private readonly disposables: { dispose(): void }[] = [];
    private blade?: THREE.Object3D;
    private clock = 0;
    private angle = 0;
    private speed = 0;
    private readonly local = new THREE.Vector3();
    private readonly push = new THREE.Vector3();

    public constructor(options: PendulumOptions = {}) {
        const merged = { ...PENDULUM_DEFAULTS, ...options };
        this.options = { ...merged, headRadius: merged.headRadius ?? merged.bladeSize * PENDULUM_HEAD.radius,
            headThickness: merged.headThickness ?? merged.bladeSize * PENDULUM_HEAD.thickness };
        const { length, rodRadius, rodColor, mountColor, bladeSize } = this.options;
        this.view.name = 'Pendulum';
        // (The mount at the pivot, the rod down to the blade's handle.)
        const mountGeometry = new THREE.BoxGeometry(0.5, 0.3, 0.5);
        const mountMaterial = new THREE.MeshStandardMaterial({ color: mountColor, roughness: 0.7, metalness: 0.3 });
        const mount = new THREE.Mesh(mountGeometry, mountMaterial);
        // (Down to the blade's top: the head's middle at the arm's end, the rest of the blade above it.)
        const rodLength = Math.max(0.2, length - bladeSize * (1 - PENDULUM_HEAD.middle));
        const rodGeometry = new THREE.CylinderGeometry(rodRadius, rodRadius, rodLength, 10).translate(0, -rodLength / 2, 0);
        const rodMaterial = new THREE.MeshStandardMaterial({ color: rodColor, roughness: 0.5, metalness: 0.6 });
        const rod = new THREE.Mesh(rodGeometry, rodMaterial);
        rod.castShadow = true;
        this.arm.add(rod);
        this.view.add(mount, this.arm);
        this.disposables.push(mountGeometry, mountMaterial, rodGeometry, rodMaterial);
        const { hang } = this.options;
        if (hang > 0) {
            const barGeometry = new THREE.CylinderGeometry(0.1, 0.1, hang, 8).translate(0, hang / 2, 0);
            this.view.add(new THREE.Mesh(barGeometry, mountMaterial));
            this.disposables.push(barGeometry);
        }
        if (options.blade) this.setBlade(options.blade);
        this.update(0);
    }

    /** Hangs it from `pivot` (world), swinging along `along` (flat, world). */
    public place(pivot: THREE.Vector3, along: THREE.Vector3): this {
        this.view.position.copy(pivot);
        // (Its x along `along`: about y, x goes to (cos a, 0, -sin a).)
        this.view.rotation.y = Math.atan2(-along.z, along.x);
        this.view.updateMatrixWorld(true);
        return this;
    }

    /** The blade (a model; cloned): upside down, scaled to bladeSize tall, its head round the arm's end. */
    public setBlade(model: THREE.Object3D): void {
        if (this.blade) this.arm.remove(this.blade);
        const { length, bladeSize } = this.options;
        const blade = model.clone(true);
        blade.rotation.z = Math.PI;
        const holder = new THREE.Group();
        holder.add(blade);
        const box = new THREE.Box3().setFromObject(holder);
        const size = box.getSize(new THREE.Vector3());
        const scale = bladeSize / Math.max(1e-3, size.y);
        holder.scale.setScalar(scale);
        // (Its bottom so the head's middle (PENDULUM_HEAD.middle up from it) is at the arm's end; its top, the handle's end,
        // at the rod's.)
        holder.position.set(-(box.min.x + box.max.x) / 2 * scale, -length - bladeSize * PENDULUM_HEAD.middle - box.min.y * scale,
            -(box.min.z + box.max.z) / 2 * scale);
        // (The file's material says nothing of metalness (so: all metal, near black with nothing to reflect): its vertex
        // colours on a plain one, as the wall game draws it.)
        holder.traverse(child => {
            if (!(child instanceof THREE.Mesh)) return;
            child.castShadow = true;
            const material = new THREE.MeshStandardMaterial({ vertexColors: !!child.geometry.getAttribute('color'), roughness: 0.55, metalness: 0 });
            this.disposables.push(material);
            child.material = material;
        });
        this.blade = holder;
        this.arm.add(holder);
    }

    public update(delta: number): void {
        const { amplitude, period, phase } = this.options;
        this.clock += delta;
        const t = cycleTime(this.clock, period, phase) / period * Math.PI * 2;
        this.angle = amplitude * Math.sin(t);
        this.speed = amplitude * Math.cos(t);
        this.arm.rotation.z = this.angle;
    }

    public touch(feet: THREE.Vector3, height: number, radius: number): THREE.Vector3 | undefined {
        const { length, headRadius, headThickness } = this.options;
        // (The body in the pendulum's own space: its swing in x-y, its pivot at 0.)
        this.local.copy(feet);
        this.view.worldToLocal(this.local);
        if (Math.abs(this.local.z) > radius + headThickness) return undefined;
        // (The head's middle: down the arm, swung.)
        const headX = Math.sin(this.angle) * length, headY = -Math.cos(this.angle) * length;
        const nearestY = THREE.MathUtils.clamp(headY, this.local.y, this.local.y + height);
        if (Math.hypot(this.local.x - headX, nearestY - headY) > headRadius + radius) return undefined;
        // (Shoved the way it's swinging (its x, signed), and up a little.)
        const way = this.speed >= 0 ? 1 : -1;
        this.push.set(way, 0, 0).applyQuaternion(this.view.quaternion).setY(0).normalize();
        this.push.y = 0.35;
        return this.push.normalize();
    }

    public dispose(): void {
        for (const item of this.disposables) item.dispose();
        this.view.removeFromParent();
    }
}
