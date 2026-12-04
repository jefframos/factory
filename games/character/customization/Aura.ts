import * as THREE from 'three';
import { AURA_STYLES, type AuraId } from './catalog';
import type { CharacterInstance } from '../packs/types';

const torsoAnchors = new WeakMap<THREE.Object3D, THREE.Object3D>();

export function torsoPosition(character: Pick<CharacterInstance, 'root' | 'metrics'>, target: THREE.Vector3): THREE.Vector3 {
    let anchor = torsoAnchors.get(character.root);
    if (!anchor) {
        anchor = character.root.getObjectByName('Spine2') ?? character.root.getObjectByName('UpperChest')
            ?? character.root.getObjectByName('Chest') ?? character.root.getObjectByName('Spine1')
            ?? character.root.getObjectByName('Spine') ?? character.root;
        torsoAnchors.set(character.root, anchor);
    }
    anchor.getWorldPosition(target);
    if (anchor === character.root) target.y += character.metrics.height * 0.6;
    return target;
}

/** Bounded movement effects; no physics, commerce, or dependency on the playground. */
export class Aura {
    public readonly root = new THREE.Group();
    private readonly count = 64;
    private readonly positions = new Float32Array(64 * 3);
    private readonly colors = new Float32Array(64 * 3);
    private readonly ages = new Float32Array(64).fill(10);
    private readonly geometry = new THREE.BufferGeometry();
    private readonly material = new THREE.PointsMaterial({ size: 0.1, transparent: true, opacity: 0.8, depthWrite: false, vertexColors: true });
    private readonly previous = new THREE.Vector3();
    private readonly ribbonPositions = new Float32Array(64 * 2 * 3);
    private readonly ribbonColors = new Float32Array(64 * 2 * 3);
    private readonly ribbonGeometry = new THREE.BufferGeometry();
    private readonly ribbonMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.65, depthWrite: false, side: THREE.DoubleSide, vertexColors: true });
    private readonly points: THREE.Points;
    private readonly ribbon: THREE.Mesh;
    private initialized = false;
    private cursor = 0;
    private elapsed = 0;
    private id: AuraId = 'none';
    private palette = [new THREE.Color('#ffffff')];
    private readonly color = new THREE.Color();
    private readonly anchorPosition = new THREE.Vector3();

    public constructor(scene: THREE.Scene) {
        this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
        this.points = new THREE.Points(this.geometry, this.material);
        this.points.frustumCulled = false;
        const indices: number[] = [];
        for (let i = 0; i < this.count - 1; i++) {
            const a = i * 2;
            indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        this.ribbonGeometry.setAttribute('position', new THREE.BufferAttribute(this.ribbonPositions, 3));
        this.ribbonGeometry.setAttribute('color', new THREE.BufferAttribute(this.ribbonColors, 3));
        this.ribbonGeometry.setIndex(indices);
        this.ribbon = new THREE.Mesh(this.ribbonGeometry, this.ribbonMaterial);
        this.ribbon.frustumCulled = false;
        this.root.add(this.points, this.ribbon);
        scene.add(this.root);
        this.reset();
    }
    public set(id: AuraId): void {
        if (id === this.id) return;
        this.id = id;
        this.palette = AURA_STYLES[id].colors.map((color) => new THREE.Color(color));
        this.material.size = id.endsWith('trail') ? 0.13 : 0.07;
        this.reset();
    }
    public reset(): void {
        this.ages.fill(10);
        this.positions.fill(-10000);
        this.geometry.attributes.position.needsUpdate = true;
        this.initialized = false;
        this.elapsed = 0;
        this.cursor = 0;
        this.ribbonGeometry.setDrawRange(0, 0);
    }
    public follow(delta: number, character: Pick<CharacterInstance, 'root' | 'metrics'>, moving: boolean): void {
        this.update(delta, torsoPosition(character, this.anchorPosition), moving);
    }
    public update(delta: number, position: THREE.Vector3, moving: boolean): void {
        if (this.initialized && this.previous.distanceTo(position) > 3) this.reset();
        this.previous.copy(position);
        this.initialized = true;
        this.root.visible = this.id !== 'none';
        this.points.visible = !this.id.endsWith('trail');
        this.ribbon.visible = this.id.endsWith('trail');
        this.elapsed += delta;
        for (let i = 0; i < this.count; i++) {
            this.ages[i] += delta;
            if (this.ages[i] > 0.65) this.positions[i * 3 + 1] = -10000;
            else if (!this.id.endsWith('trail')) this.positions[i * 3 + 1] += delta * 0.4;
        }
        if (moving && this.id !== 'none') {
            const spawn = Math.min(4, Math.floor(this.elapsed / 0.025));
            for (let n = 0; n < spawn; n++) {
                const index = this.cursor++ % this.count;
                const spread = this.id.endsWith('trail') ? 0 : 0.45;
                this.positions.set([
                    position.x + (Math.random() - 0.5) * spread,
                    position.y + (this.id.endsWith('trail') ? 0 : (Math.random() - 0.5) * 0.6),
                    position.z + (Math.random() - 0.5) * spread,
                ], index * 3);
                this.ages[index] = 0;
                const colorIndex = (this.cursor / 6) % this.palette.length;
                const first = Math.floor(colorIndex);
                this.color.copy(this.palette[first]).lerp(this.palette[(first + 1) % this.palette.length], colorIndex - first);
                this.color.toArray(this.colors, index * 3);
            }
            this.elapsed %= 0.025;
        } else this.elapsed = 0;
        this.geometry.attributes.position.needsUpdate = true;
        this.geometry.attributes.color.needsUpdate = true;
        if (this.ribbon.visible) {
            let count = 0;
            for (let n = 0; n < this.count; n++) {
                const i = (this.cursor + n) % this.count;
                if (this.ages[i] > 0.65) continue;
                const thickness = 0.025 + (1 - this.ages[i] / 0.65) * 0.16;
                for (const side of [-1, 1]) {
                    this.ribbonPositions.set([this.positions[i * 3], this.positions[i * 3 + 1] + side * thickness, this.positions[i * 3 + 2]], count * 6 + (side === -1 ? 0 : 3));
                    this.ribbonColors.set(this.colors.subarray(i * 3, i * 3 + 3), count * 6 + (side === -1 ? 0 : 3));
                }
                ++count;
            }
            this.ribbonGeometry.setDrawRange(0, Math.max(0, count - 1) * 6);
            this.ribbonGeometry.attributes.position.needsUpdate = true;
            this.ribbonGeometry.attributes.color.needsUpdate = true;
        }
    }
    public dispose(): void {
        this.root.removeFromParent();
        this.geometry.dispose();
        this.material.dispose();
        this.ribbonGeometry.dispose();
        this.ribbonMaterial.dispose();
    }
}
