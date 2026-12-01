// WetFloor.ts
//
// Water on the garage floor: where the power washer's sprayed it (off the car), a dark glossy patch that slowly dries.
// One plane just over the floor, its see-through-ness a small canvas painted with soft spots and faded a little at a time.

import * as THREE from 'three';

/**
 * How much floor it covers (world units a side, round the turntable), its canvas (pixels a side), a spot's size (world
 * units), how wet a second of spraying makes it, how much dries a second, how often the drying's drawn (s), how dark and
 * glossy the water is.
 */
export const PUDDLE = { size: 16, pixels: 256, brush: 0.45, wet: 3, dry: 0.12, every: 0.12, opacity: 0.6, shine: 80 };

export class WetFloor {
    public readonly mesh: THREE.Mesh;
    private readonly canvas = document.createElement('canvas');
    private readonly ctx: CanvasRenderingContext2D;
    private readonly texture: THREE.CanvasTexture;
    private since = 0;
    private dirty = false;
    private wetSome = false;

    public constructor() {
        this.canvas.width = this.canvas.height = PUDDLE.pixels;
        this.ctx = this.canvas.getContext('2d')!;
        this.ctx.fillStyle = '#000';
        this.ctx.fillRect(0, 0, PUDDLE.pixels, PUDDLE.pixels);
        this.texture = new THREE.CanvasTexture(this.canvas);
        const material = new THREE.MeshPhongMaterial({
            color: 0x0e1c2a, specular: 0x8a9cb0, shininess: PUDDLE.shine, transparent: true, opacity: PUDDLE.opacity, alphaMap: this.texture, depthWrite: false,
        });
        this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PUDDLE.size, PUDDLE.size), material);
        this.mesh.rotation.x = -Math.PI / 2;
        this.mesh.position.y = 0.006;
        this.mesh.renderOrder = 1;
    }

    /** Sprayed at `point` (world, on the floor) for `seconds`. */
    public spray(point: THREE.Vector3, seconds: number): void {
        const px = PUDDLE.pixels / PUDDLE.size;
        const x = (point.x / PUDDLE.size + 0.5) * PUDDLE.pixels;
        const y = (point.z / PUDDLE.size + 0.5) * PUDDLE.pixels;
        if (x < -20 || y < -20 || x > PUDDLE.pixels + 20 || y > PUDDLE.pixels + 20) return;
        const r = PUDDLE.brush * px * (0.8 + Math.random() * 0.4);
        const spot = this.ctx.createRadialGradient(x, y, 0, x, y, r);
        const a = Math.min(1, seconds * PUDDLE.wet);
        spot.addColorStop(0, `rgba(255,255,255,${a})`);
        spot.addColorStop(0.6, `rgba(255,255,255,${a * 0.6})`);
        spot.addColorStop(1, 'rgba(255,255,255,0)');
        this.ctx.globalCompositeOperation = 'lighter';
        this.ctx.fillStyle = spot;
        this.ctx.fillRect(x - r, y - r, r * 2, r * 2);
        this.ctx.globalCompositeOperation = 'source-over';
        this.dirty = true;
        this.wetSome = true;
    }

    /** Drying, a little at a time. */
    public update(delta: number): void {
        this.since += delta;
        // (In steps of at least 8%: smaller ones round away in the canvas and leave a damp floor for ever.)
        if (this.wetSome && this.since >= PUDDLE.every && this.since * PUDDLE.dry >= 0.08) {
            this.ctx.fillStyle = `rgba(0,0,0,${Math.min(1, PUDDLE.dry * this.since)})`;
            this.ctx.fillRect(0, 0, PUDDLE.pixels, PUDDLE.pixels);
            this.since = 0;
            this.dirty = true;
        }
        if (this.dirty) {
            this.texture.needsUpdate = true;
            this.dirty = false;
        }
        const material = this.mesh.material as THREE.MeshPhongMaterial;
        material.opacity = PUDDLE.opacity;
        material.shininess = PUDDLE.shine;
    }

    public dispose(): void {
        this.mesh.geometry.dispose();
        (this.mesh.material as THREE.Material).dispose();
        this.texture.dispose();
    }
}
