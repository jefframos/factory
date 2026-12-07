// Chevrons.ts
//
// Way signs for any game: a row of chevrons (>>> or <<<) pointing a way, as 3D pieces (assets/chevron.glb: a ">" drawn
// white with a thick black line, made thick like the game items: tools/models/build-chevron.mjs). Each tinted from a
// gradient, in order, and the colours flow along the row the way it points (a marquee), so the eye follows it.
//
//   const model = await loadChevron();
//   const row = new ChevronRow(model);                         // CHEVRONS' count, size, colours
//   row.place(at, direction, facing);                          // world: where its middle is, the way it points, its front
//   scene.add(row.view); ... row.update(delta);
//
// `direction` and `facing` at right angles: on a wall, `facing` is the wall's normal (into the room); floating in the
// air, the way it should be seen from.

import * as THREE from 'three';
import { createGLTFLoader } from './GLTFLoaders';
import chevronUrl from './assets/chevron.glb?url';

/** Defaults: how many in a row, how tall each (m), the gap between them (a share of the size), the gradient (in order),
 * how fast its colours flow (rows a second). */
export const CHEVRONS = { count: 3, size: 0.8, gap: 0.42, colors: ['#ffe14d', '#ff9f43', '#ff5e7e'], speed: 0.9 };

export interface ChevronOptions { count?: number; size?: number; gap?: number; colors?: readonly string[]; speed?: number }

let source: Promise<THREE.Object3D> | undefined;
/** The chevron (loaded once): clone it per row (ChevronRow does). */
export function loadChevron(): Promise<THREE.Object3D> {
    source ??= createGLTFLoader().loadAsync(chevronUrl).then(gltf => gltf.scene);
    return source;
}

export class ChevronRow {
    public readonly view = new THREE.Group();
    /** Its colours flow (false: they hold still). */
    public flowing = true;
    private readonly chevrons: { mesh: THREE.Object3D; materials: THREE.MeshBasicMaterial[] }[] = [];
    private readonly gradient: THREE.Color[];
    private readonly speed: number;
    private phase = 0;

    public constructor(model: THREE.Object3D, options: ChevronOptions = {}) {
        const { count, size, gap, colors, speed } = { ...CHEVRONS, ...options };
        this.view.name = 'chevrons';
        this.gradient = colors.map(color => new THREE.Color(color));
        this.speed = speed;
        for (let i = 0; i < count; i++) {
            const mesh = model.clone(true);
            const materials: THREE.MeshBasicMaterial[] = [];
            mesh.traverse(child => {
                if (!(child instanceof THREE.Mesh)) return;
                // (Its own material each: each its own tint.)
                child.material = (child.material as THREE.MeshBasicMaterial).clone();
                materials.push(child.material as THREE.MeshBasicMaterial);
            });
            mesh.scale.setScalar(size);
            // (Along +x, the middle one at 0.)
            mesh.position.x = (i - (count - 1) / 2) * size * (gap + 0.5);
            this.view.add(mesh);
            this.chevrons.push({ mesh, materials });
        }
        this.paint();
    }

    /** Puts its middle at `at`, pointing along `direction`, its front towards `facing` (world). */
    public place(at: THREE.Vector3, direction: THREE.Vector3, facing: THREE.Vector3): this {
        const x = direction.clone().normalize();
        const z = facing.clone().sub(x.clone().multiplyScalar(facing.dot(x))).normalize();
        const y = z.clone().cross(x);
        this.view.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
        this.view.position.copy(at);
        return this;
    }

    public update(delta: number): void {
        if (!this.flowing) return;
        this.phase += delta * this.speed;
        this.paint();
    }

    public dispose(): void {
        for (const chevron of this.chevrons) for (const material of chevron.materials) material.dispose();
        this.view.removeFromParent();
    }

    /** Each chevron its colour: the gradient, in order, shifted along by the phase (towards where it points). */
    private paint(): void {
        const count = this.chevrons.length, stops = this.gradient.length;
        this.chevrons.forEach((chevron, i) => {
            // (0 to 1 round the gradient and back: a loop with no jump.)
            const t = ((i / count - this.phase) % 1 + 1) % 1;
            const along = (t < 0.5 ? t * 2 : 2 - t * 2) * (stops - 1);
            const from = Math.floor(along), to = Math.min(stops - 1, from + 1);
            const color = this.gradient[from].clone().lerp(this.gradient[to], along - from);
            for (const material of chevron.materials) material.color.copy(color);
        });
    }
}
