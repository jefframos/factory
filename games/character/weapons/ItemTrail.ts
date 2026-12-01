import * as THREE from 'three';
import { disposeObject } from '../packs/runtime';
import type { TrailSettings } from './catalog';
import { applyItemFit } from './transforms';

const SAMPLE_LIMIT = 96;
const RING_SIZE = 8;
const VERTEX_LIMIT = (SAMPLE_LIMIT - 1) * RING_SIZE * 6;

interface Sample { time: number; points: THREE.Vector3[]; center: THREE.Vector3 }

export class ItemTrail {
    public readonly emitter = new THREE.Group();
    private helper?: THREE.Object3D;
    private readonly geometry = new THREE.BufferGeometry();
    private readonly positions = new Float32Array(VERTEX_LIMIT * 3);
    private readonly colors = new Float32Array(VERTEX_LIMIT * 4);
    private readonly material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    private readonly mesh = new THREE.Mesh(this.geometry, this.material);
    private readonly samples: Sample[] = [];
    private settings?: TrailSettings;
    private time = 0;
    private emitting = false;

    public constructor(scene: THREE.Scene) {
        this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
        this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 4).setUsage(THREE.DynamicDrawUsage));
        this.geometry.setDrawRange(0, 0);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 2;
        this.emitter.name = 'TrailEmitter';
        scene.add(this.mesh);
    }

    public bind(target: THREE.Object3D, settings: TrailSettings): void {
        this.clear();
        target.add(this.emitter);
        this.configure(settings);
    }

    public configure(settings: TrailSettings): void {
        this.settings = settings;
        applyItemFit(this.emitter, settings.emitter);
        if (this.helper) disposeObject(this.helper);
        if (settings.shape === 'sphere') {
            this.helper = new THREE.Mesh(new THREE.SphereGeometry(settings.radius, 12, 8),
                new THREE.MeshBasicMaterial({ color: settings.color, wireframe: true, depthTest: false }));
        } else {
            this.helper = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, -settings.length / 2, 0), new THREE.Vector3(0, settings.length / 2, 0),
            ]), new THREE.LineBasicMaterial({ color: settings.color, depthTest: false }));
        }
        this.helper.renderOrder = 3;
        this.emitter.add(this.helper);
        this.resetHistory();
    }

    public showHelper(visible: boolean): void { this.emitter.visible = visible; }

    public resetHistory(): void {
        this.samples.length = 0;
        this.geometry.setDrawRange(0, 0);
        this.emitting = false;
    }

    public clear(): void {
        this.resetHistory();
        this.emitter.removeFromParent();
    }

    public update(delta: number, emit: boolean): void {
        const settings = this.settings;
        if (!settings || !this.emitter.parent || delta === 0) return;
        this.time += delta;
        while (this.samples.length && this.time - this.samples[0].time > settings.lifetime) this.samples.shift();
        const active = emit && settings.enabled;
        if (active && !this.emitting) this.samples.length = 0;
        if (active) {
            this.emitter.updateWorldMatrix(true, false);
            const center = this.emitter.getWorldPosition(new THREE.Vector3());
            const previous = this.samples[this.samples.length - 1];
            let points: THREE.Vector3[];
            if (settings.shape === 'line') {
                points = [-1, 1].map((sign) => new THREE.Vector3(0, sign * settings.length / 2, 0).applyMatrix4(this.emitter.matrixWorld));
            } else {
                const direction = previous ? center.clone().sub(previous.center) : new THREE.Vector3(0, 0, 1);
                if (direction.lengthSq() < 0.000001) direction.set(0, 0, 1);
                direction.normalize();
                const reference = Math.abs(direction.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
                const across = previous ? previous.points[0].clone().sub(previous.center).projectOnPlane(direction) : reference.cross(direction);
                if (across.lengthSq() < 0.000001) across.copy(reference).cross(direction);
                across.normalize();
                const up = direction.clone().cross(across).normalize();
                const radius = settings.radius * this.emitter.getWorldScale(new THREE.Vector3()).x;
                points = Array.from({ length: RING_SIZE }, (_, index) => {
                    const angle = index / RING_SIZE * Math.PI * 2;
                    return center.clone().addScaledVector(across, Math.cos(angle) * radius).addScaledVector(up, Math.sin(angle) * radius);
                });
            }
            if (!previous || points.some((point, index) => point.distanceToSquared(previous.points[index]) > 0.000001)) {
                this.samples.push({ time: this.time, points, center });
                if (this.samples.length > SAMPLE_LIMIT) this.samples.shift();
            }
        }
        this.emitting = active;
        const color = new THREE.Color(settings.color);
        let count = 0;
        const vertex = (sample: Sample, point: THREE.Vector3) => {
            point.toArray(this.positions, count * 3);
            this.colors.set([color.r, color.g, color.b, settings.opacity * Math.max(0, 1 - (this.time - sample.time) / settings.lifetime)], count * 4);
            count++;
        };
        for (let i = 1; i < this.samples.length; i++) {
            const a = this.samples[i - 1];
            const b = this.samples[i];
            const edges = settings.shape === 'line' ? 1 : RING_SIZE;
            for (let edge = 0; edge < edges; edge++) {
                const next = (edge + 1) % a.points.length;
                vertex(a, a.points[edge]); vertex(b, b.points[edge]); vertex(a, a.points[next]);
                vertex(a, a.points[next]); vertex(b, b.points[edge]); vertex(b, b.points[next]);
            }
        }
        this.geometry.setDrawRange(0, count);
        this.geometry.attributes.position.needsUpdate = true;
        this.geometry.attributes.color.needsUpdate = true;
    }

    public dispose(): void {
        this.clear();
        if (this.helper) disposeObject(this.helper);
        this.mesh.removeFromParent();
        this.geometry.dispose();
        this.material.dispose();
    }
}
