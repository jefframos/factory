// PickupSparkle.ts: what makes a special pickup look special (gems, a gem chest, a star): a soft halo behind it that
// breathes, and little four-pointed sparkles drifting up round it, twinkling. Both always face the camera, glow
// (additive, no depth write) and take no light. EconomyPickup adds one for the models with a `glow` colour
// (EconomyModelList); any game can add one to anything:
//
//   const sparkle = new PickupSparkle('#c27dff', 0.6); item.add(sparkle.view); ... sparkle.update(delta);
//
// PICKUP_FX switches each part off (a debug panel's Effects).

import * as THREE from 'three';

export const PICKUP_FX = { halo: true, sparkles: true };

export const PICKUP_SPARKLE = {
    /** The halo: across (× the item's size), its strength, how fast and how much it breathes. */
    halo: { size: 2.6, opacity: 0.55, pulse: 2.2, swell: 0.12 },
    /** The sparkles: how many, how far out (× size), how high they rise (× size) and how fast (per s), their size (m). */
    sparkles: { count: 7, spread: 0.75, rise: 1.3, speed: 0.45, size: 0.16 },
};

let haloTexture: THREE.Texture | undefined;
let starTexture: THREE.Texture | undefined;

/** A soft round glow, white (the material tints it). */
function halo(): THREE.Texture {
    if (haloTexture) return haloTexture;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas is unavailable for the pickup halo');
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(0.6, 'rgba(255,255,255,0.15)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    haloTexture = new THREE.CanvasTexture(canvas);
    haloTexture.colorSpace = THREE.SRGBColorSpace;
    return haloTexture;
}

/** A four-pointed twinkle with a bright core. */
function star(): THREE.Texture {
    if (starTexture) return starTexture;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas is unavailable for the pickup sparkles');
    context.translate(32, 32);
    const glow = context.createRadialGradient(0, 0, 0, 0, 0, 14);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = glow;
    context.fillRect(-32, -32, 64, 64);
    context.fillStyle = '#ffffff';
    context.beginPath();
    for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4, r = i % 2 ? 4 : 30;
        context.lineTo(Math.sin(angle) * r, -Math.cos(angle) * r);
    }
    context.closePath();
    context.fill();
    starTexture = new THREE.CanvasTexture(canvas);
    starTexture.colorSpace = THREE.SRGBColorSpace;
    return starTexture;
}

export class PickupSparkle {
    /** Put it where the item's middle is (it follows nothing on its own). */
    public readonly view = new THREE.Group();
    private readonly halo: THREE.Sprite;
    private readonly points: THREE.Points;
    private readonly seeds: { angle: number; radius: number; phase: number }[] = [];
    private readonly positions: Float32Array;
    private readonly material: THREE.PointsMaterial;
    private time = Math.random() * 10;

    /** `color`: the glow's; `size`: the item's (m). */
    public constructor(color: string, private readonly size: number) {
        const { halo: h, sparkles: s } = PICKUP_SPARKLE;
        this.halo = new THREE.Sprite(new THREE.SpriteMaterial({
            map: halo(), color, transparent: true, opacity: h.opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
        }));
        this.halo.scale.setScalar(size * h.size);
        this.halo.renderOrder = -1;
        this.view.add(this.halo);
        this.positions = new Float32Array(s.count * 3);
        for (let i = 0; i < s.count; i++) {
            this.seeds.push({ angle: (i / s.count) * Math.PI * 2 + Math.random() * 0.6, radius: (0.5 + Math.random() * 0.5) * s.spread * size, phase: Math.random() });
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        // (Mixed with white: the sparkles read as bright glints of the colour.)
        this.material = new THREE.PointsMaterial({
            map: star(), color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.45), size: s.size, transparent: true,
            depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
        });
        this.points = new THREE.Points(geometry, this.material);
        this.points.frustumCulled = false;
        this.view.add(this.points);
        this.update(0);
    }

    public update(delta: number): void {
        this.time += delta;
        const { halo: h, sparkles: s } = PICKUP_SPARKLE;
        this.halo.visible = PICKUP_FX.halo;
        this.halo.scale.setScalar(this.size * h.size * (1 + Math.sin(this.time * h.pulse) * h.swell));
        this.points.visible = PICKUP_FX.sparkles;
        if (!PICKUP_FX.sparkles) return;
        // (Each rises from below the item to above it, round its own spot, then starts again; brightest midway.)
        this.seeds.forEach((seed, i) => {
            const t = (seed.phase + this.time * s.speed) % 1;
            const angle = seed.angle + this.time * 0.6;
            this.positions[i * 3] = Math.cos(angle) * seed.radius;
            this.positions[i * 3 + 1] = (t - 0.45) * s.rise * this.size;
            this.positions[i * 3 + 2] = Math.sin(angle) * seed.radius;
        });
        this.points.geometry.getAttribute('position').needsUpdate = true;
        this.material.opacity = 0.75 + Math.sin(this.time * 9) * 0.25;
    }

    public dispose(): void {
        this.view.removeFromParent();
        this.points.geometry.dispose();
        this.material.dispose();
        this.halo.material.dispose();
    }
}
