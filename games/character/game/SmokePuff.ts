// SmokePuff.ts: a burst of smoke someone vanishes in (a lava death): soft round puffs thrown out and up from a spot,
// swelling and fading, the first ones lit hot (ember orange) cooling to grey. One puff at a time (the sprites reused).
//
//   const smoke = new SmokePuff(scene);
//   smoke.burst(position, height);       // where (its feet) and how tall the body is
//   smoke.update(delta);                 // each frame

import * as THREE from 'three';

export const SMOKE_PUFF = {
    count: 18,
    /** How long a puff lasts (s), how fast they're thrown (m/s), how big they swell to (m). */
    life: 0.9,
    speed: 2.6,
    size: 1.1,
    /** Hot to cold (lava). */
    hot: '#ff8a3c',
    color: '#d9d4cf',
    /** Poison's: acid green to a sickly haze. */
    poisonHot: '#9dff4a',
    poisonColor: '#b7cf9e',
};

/** A soft round puff, white (tinted per sprite). */
function puffTexture(): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.55, 'rgba(255,255,255,0.75)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

interface Puff { sprite: THREE.Sprite; velocity: THREE.Vector3; age: number; life: number; size: number; spin: number }

export class SmokePuff {
    private readonly group = new THREE.Group();
    private readonly puffs: Puff[] = [];
    private readonly texture = puffTexture();
    private readonly hot = new THREE.Color();
    private readonly cold = new THREE.Color();
    private kind: 'lava' | 'poison' = 'lava';

    public constructor(scene: THREE.Scene) {
        for (let i = 0; i < SMOKE_PUFF.count; i++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false, fog: true }));
            sprite.visible = false;
            this.group.add(sprite);
            this.puffs.push({ sprite, velocity: new THREE.Vector3(), age: 0, life: 1, size: 1, spin: 0 });
        }
        scene.add(this.group);
    }

    /** A burst at `at` (feet), up a body `height` tall: lava's colours or poison's. */
    public burst(at: THREE.Vector3, height: number, kind: 'lava' | 'poison' = 'lava'): void {
        this.kind = kind;
        const { speed, life, size } = SMOKE_PUFF;
        this.puffs.forEach((puff, i) => {
            const angle = (i / this.puffs.length) * Math.PI * 2 + Math.random() * 0.5;
            const out = speed * (0.4 + Math.random() * 0.6);
            puff.sprite.position.set(at.x + Math.cos(angle) * 0.2, at.y + Math.random() * height * 0.9, at.z + Math.sin(angle) * 0.2);
            puff.velocity.set(Math.cos(angle) * out, speed * (0.35 + Math.random() * 0.7), Math.sin(angle) * out);
            puff.age = -Math.random() * 0.08;
            puff.life = life * (0.7 + Math.random() * 0.5);
            puff.size = size * (0.6 + Math.random() * 0.6);
            puff.spin = (Math.random() - 0.5) * 3;
            puff.sprite.visible = false;
        });
    }

    public update(delta: number): void {
        this.hot.set(this.kind === 'poison' ? SMOKE_PUFF.poisonHot : SMOKE_PUFF.hot);
        this.cold.set(this.kind === 'poison' ? SMOKE_PUFF.poisonColor : SMOKE_PUFF.color);
        for (const puff of this.puffs) {
            if (puff.age >= puff.life) continue;
            puff.age += delta;
            const { sprite } = puff;
            if (puff.age < 0) continue;
            if (puff.age >= puff.life) { sprite.visible = false; continue; }
            const t = puff.age / puff.life;
            sprite.visible = true;
            // (Slowing as it spreads; drifting up.)
            puff.velocity.multiplyScalar(Math.exp(-3.2 * delta));
            puff.velocity.y += 0.8 * delta;
            sprite.position.addScaledVector(puff.velocity, delta);
            sprite.scale.setScalar(puff.size * (0.35 + 0.65 * Math.sqrt(t)));
            sprite.material.rotation += puff.spin * delta;
            sprite.material.color.copy(this.hot).lerp(this.cold, Math.min(1, t * 3));
            sprite.material.opacity = (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9) * 0.9;
        }
    }

    public dispose(): void {
        this.group.removeFromParent();
        for (const { sprite } of this.puffs) sprite.material.dispose();
        this.texture.dispose();
    }
}
