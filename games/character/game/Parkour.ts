import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { disposeObject } from '../packs/runtime';
import type { Collider, PhysicsWorld } from './Physics';

/** A platform that follows `path(time)` (its centre), carrying whoever stands on it (FreeController's support collider). */
export interface MovingPlatform {
    /** What's seen: a box, or the model it carries. */
    readonly mesh: THREE.Object3D;
    readonly collider: Collider;
    readonly size: THREE.Vector3;
    path(time: number, out: THREE.Vector3): void;
}

/** A solid box in a model's own space (before its turn), metres. */
export interface PropBox {
    min: readonly [number, number, number];
    max: readonly [number, number, number];
}

export interface ParkourOptions {
    /** Edges at least this high get a yellow lip (the grabbable edges' mark); Infinity: none. */
    lipFrom?: number;
    lipColor?: string;
}

/**
 * Obstacle-course building blocks on the package's box physics: solid blocks, stairs, moving platforms and signs.
 * Any game can lay out a course with it; the host steps `fixedUpdate` with its physics and disposes it.
 */
export class Parkour {
    public readonly group = new THREE.Group();
    public readonly platforms: MovingPlatform[] = [];
    public readonly colliders: Collider[] = [];
    private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
    private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
    private readonly options: Required<ParkourOptions>;
    private time = 0;
    private readonly point = new THREE.Vector3();

    public constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld, options: ParkourOptions = {}) {
        this.options = { lipFrom: 1.2, lipColor: '#ffd34d', ...options };
        this.group.name = 'Parkour';
        scene.add(this.group);
    }

    public material(color: string): THREE.MeshStandardMaterial {
        let material = this.materials.get(color);
        if (!material) {
            material = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
            this.materials.set(color, material);
        }
        return material;
    }

    /** A solid box, `base` its bottom. `ledge: false` keeps its edges from being grabbed. */
    public block(x: number, z: number, width: number, depth: number, height: number, color: string, base = 0, ledge = true): Collider {
        const mesh = new THREE.Mesh(this.unitBox, this.material(color));
        mesh.scale.set(width, height, depth);
        mesh.position.set(x, base + height / 2, z);
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        const collider = this.physics.addStatic(new THREE.Vector3(x - width / 2, base, z - depth / 2),
            new THREE.Vector3(x + width / 2, base + height, z + depth / 2), ledge);
        this.colliders.push(collider);
        if (ledge && base + height >= this.options.lipFrom) {
            const top = base + height;
            for (const [lx, lz, lw, ld] of [
                [x, z - depth / 2, width + 0.02, 0.1], [x, z + depth / 2, width + 0.02, 0.1],
                [x - width / 2, z, 0.1, depth + 0.02], [x + width / 2, z, 0.1, depth + 0.02],
            ]) {
                const lip = new THREE.Mesh(this.unitBox, this.material(this.options.lipColor));
                lip.scale.set(lw, 0.06, ld);
                lip.position.set(lx, top - 0.027, lz);
                this.group.add(lip);
            }
        }
        return collider;
    }

    /**
     * A toy-like block with rounded edges (`radius`), `base` its bottom: its own geometry, the collider still its box.
     * `ledge` (default on): its top edges can be grabbed (no lips: the round edge is the mark).
     */
    public rounded(x: number, z: number, width: number, depth: number, height: number, color: string, base = 0, radius = 0.18, ledge = true): Collider {
        const round = Math.min(radius, width / 2, height / 2, depth / 2);
        const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, 3, round), this.material(color));
        mesh.position.set(x, base + height / 2, z);
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        const collider = this.physics.addStatic(new THREE.Vector3(x - width / 2, base, z - depth / 2),
            new THREE.Vector3(x + width / 2, base + height, z + depth / 2), ledge);
        this.colliders.push(collider);
        return collider;
    }

    /** `count` steps from (x, base, z) going `direction` (unit XZ), each `rise` up and `run` along. */
    public stairs(x: number, z: number, direction: THREE.Vector2, count: number, width: number, rise: number, run: number, color: string, base = 0): void {
        const along = direction.clone().normalize();
        for (let i = 0; i < count; i++) {
            const cx = x + along.x * run * (i + 0.5);
            const cz = z + along.y * run * (i + 0.5);
            const [w, d] = Math.abs(along.x) > Math.abs(along.y) ? [run, width] : [width, run];
            this.block(cx, cz, w, d, base + rise * (i + 1), color, 0, false);
        }
    }

    /**
     * A model (furniture, a crate...) standing at (x, y, z), turned `turns` quarter turns about Y, solid as `boxes` (its own
     * space; default its bounds). Quarter turns keep the boxes axis-aligned, as the physics needs.
     */
    public prop(model: THREE.Object3D, x: number, y: number, z: number, turns = 0, boxes?: readonly PropBox[]): Collider[] {
        const view = model.clone(true);
        view.position.set(x, y, z);
        view.rotation.y = turns * Math.PI / 2;
        view.traverse((object) => { if (object instanceof THREE.Mesh) object.castShadow = object.receiveShadow = true; });
        this.group.add(view);
        let solid = boxes;
        if (!solid) {
            const bounds = new THREE.Box3().setFromObject(model);
            solid = [{ min: bounds.min.toArray(), max: bounds.max.toArray() }];
        }
        const angle = turns * Math.PI / 2;
        const cos = Math.round(Math.cos(angle)), sin = Math.round(Math.sin(angle));
        return solid.map((box) => {
            // (Turned about Y: x' = x cos + z sin, z' = -x sin + z cos; both corners, then their min and max.)
            const ax = box.min[0] * cos + box.min[2] * sin, az = -box.min[0] * sin + box.min[2] * cos;
            const bx = box.max[0] * cos + box.max[2] * sin, bz = -box.max[0] * sin + box.max[2] * cos;
            const collider = this.physics.addStatic(
                new THREE.Vector3(x + Math.min(ax, bx), y + box.min[1], z + Math.min(az, bz)),
                new THREE.Vector3(x + Math.max(ax, bx), y + box.max[1], z + Math.max(az, bz)), false);
            this.colliders.push(collider);
            return collider;
        });
    }

    /**
     * A box moving along `path` (its centre at a time, seconds). `model`: what's seen instead of the box (its feet put at the
     * box's bottom, turned `turns` quarter turns).
     */
    public moving(size: THREE.Vector3, color: string, path: (time: number, out: THREE.Vector3) => void,
        model?: THREE.Object3D, turns = 0): MovingPlatform {
        let mesh: THREE.Object3D;
        if (model) {
            mesh = new THREE.Group();
            const view = model.clone(true);
            view.position.y = -size.y / 2;
            view.rotation.y = turns * Math.PI / 2;
            view.traverse((object) => { if (object instanceof THREE.Mesh) object.castShadow = object.receiveShadow = true; });
            mesh.add(view);
        } else {
            const box = new THREE.Mesh(this.unitBox, this.material(color));
            box.scale.copy(size);
            box.castShadow = box.receiveShadow = true;
            mesh = box;
        }
        this.group.add(mesh);
        const collider = this.physics.addStatic(new THREE.Vector3(), new THREE.Vector3(), false);
        this.colliders.push(collider);
        const platform: MovingPlatform = { mesh, collider, size: size.clone(), path };
        this.platforms.push(platform);
        this.place(platform);
        return platform;
    }

    /** A sign facing +Z (turned by `rotation`). */
    public sign(text: string, x: number, y: number, z: number, rotation = 0, width = 2.4): THREE.Mesh {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 128;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('2D canvas is unavailable for parkour signs');
        context.fillStyle = 'rgba(23, 37, 61, 0.85)';
        context.beginPath();
        context.roundRect(4, 4, 504, 120, 28);
        context.fill();
        context.fillStyle = '#fff6de';
        context.font = 'bold 64px system-ui, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(text, 256, 68, 480);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 4),
            new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }));
        mesh.position.set(x, y, z);
        mesh.rotation.y = rotation;
        this.group.add(mesh);
        return mesh;
    }

    /** Moves the platforms; call each fixed step before the controller's. */
    public fixedUpdate(delta: number): void {
        this.time += delta;
        for (const platform of this.platforms) this.place(platform);
    }

    private place(platform: MovingPlatform): void {
        platform.path(this.time, this.point);
        platform.mesh.position.copy(this.point);
        const half = platform.size;
        platform.collider.min.set(this.point.x - half.x / 2, this.point.y - half.y / 2, this.point.z - half.z / 2);
        platform.collider.max.set(this.point.x + half.x / 2, this.point.y + half.y / 2, this.point.z + half.z / 2);
    }

    public dispose(): void {
        for (const collider of this.colliders) {
            const index = this.physics.statics.indexOf(collider);
            if (index >= 0) this.physics.statics.splice(index, 1);
        }
        this.group.traverse((object) => {
            if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshBasicMaterial) object.material.map?.dispose();
        });
        disposeObject(this.group);
        this.group.removeFromParent();
        this.unitBox.dispose();
        for (const material of this.materials.values()) material.dispose();
    }
}
