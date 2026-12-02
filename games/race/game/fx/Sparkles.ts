// Sparkles.ts
//
// A burst of sparkles in the 3D world (a pickup taken): little four-pointed stars with a soft glow, thrown out from a point
// in all directions (more upwards), slowing, falling a little, shrinking and fading. Pooled: made once, reused.

import * as THREE from 'three';

/** A burst: how many, how fast they fly (units a second), how long they last (s), their size, how much they fall. */
export const SPARKLES = { count: 14, speed: 7, life: 0.5, size: 0.9, gravity: 6, drag: 3 };

interface Spark {
    sprite: THREE.Sprite;
    velocity: THREE.Vector3;
    age: number;
    life: number;
    size: number;
}

/** A four-pointed star with a soft round glow (white: tinted by each sparkle's colour). */
function starTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const glow = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    glow.addColorStop(0, 'rgba(255,255,255,0.9)');
    glow.addColorStop(0.25, 'rgba(255,255,255,0.35)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(32, 2);
    g.quadraticCurveTo(35, 29, 62, 32);
    g.quadraticCurveTo(35, 35, 32, 62);
    g.quadraticCurveTo(29, 35, 2, 32);
    g.quadraticCurveTo(29, 29, 32, 2);
    g.fill();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

export class Sparkles {
    public readonly group = new THREE.Group();
    private readonly texture = starTexture();
    private readonly free: Spark[] = [];
    private readonly live: Spark[] = [];

    /** A burst at `at`, in this colour. */
    public burst(at: THREE.Vector3, color: number): void {
        for (let k = 0; k < SPARKLES.count; k++) {
            const spark = this.free.pop() ?? this.make();
            const direction = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 1.4 - 0.2, Math.random() * 2 - 1).normalize();
            spark.velocity.copy(direction).multiplyScalar(SPARKLES.speed * (0.5 + Math.random() * 0.7));
            spark.age = 0;
            spark.life = SPARKLES.life * (0.6 + Math.random() * 0.6);
            spark.size = SPARKLES.size * (0.5 + Math.random() * 0.8);
            spark.sprite.position.copy(at);
            // (Mostly its colour, now and then white.)
            (spark.sprite.material as THREE.SpriteMaterial).color.setHex(Math.random() < 0.3 ? 0xffffff : color);
            spark.sprite.visible = true;
            this.live.push(spark);
        }
    }

    public update(dt: number): void {
        for (let k = this.live.length - 1; k >= 0; k--) {
            const spark = this.live[k];
            spark.age += dt;
            const t = spark.age / spark.life;
            if (t >= 1) {
                spark.sprite.visible = false;
                this.live.splice(k, 1);
                this.free.push(spark);
                continue;
            }
            spark.velocity.multiplyScalar(Math.exp(-SPARKLES.drag * dt));
            spark.velocity.y -= SPARKLES.gravity * dt;
            spark.sprite.position.addScaledVector(spark.velocity, dt);
            // (Pops up big, then shrinks away; a twinkle.)
            const size = spark.size * Math.min(1, t * 8) * (1 - t) * (0.8 + Math.sin(spark.age * 40) * 0.2);
            spark.sprite.scale.setScalar(Math.max(0.001, size));
            (spark.sprite.material as THREE.SpriteMaterial).opacity = 1 - t * t;
        }
    }

    /** Every sparkle gone (a new race). */
    public clear(): void {
        for (const spark of this.live) {
            spark.sprite.visible = false;
            this.free.push(spark);
        }
        this.live.length = 0;
    }

    private make(): Spark {
        const material = new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
        const sprite = new THREE.Sprite(material);
        sprite.renderOrder = 5;
        this.group.add(sprite);
        return { sprite, velocity: new THREE.Vector3(), age: 0, life: 1, size: 1 };
    }

    public dispose(): void {
        for (const spark of [...this.live, ...this.free]) (spark.sprite.material as THREE.Material).dispose();
        this.texture.dispose();
        this.group.removeFromParent();
    }
}
