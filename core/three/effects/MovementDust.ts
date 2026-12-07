// MovementDust.ts
//
// Soft smoke puffs from a moving body's feet (any game's: it reads a few numbers off its controller each frame):
//  - steps: a puff every stride while moving on the ground (walking too: fewer, they come by distance), left foot then
//    right;
//  - jumps: a ring of puffs where it left the ground;
//  - air jumps (a double jump and on): a ring in the air, under the feet;
//  - landings: a ring on landing, bigger the harder it came down.
// Each kind has its switch (`options`, live: a debug panel can flip them). Two looks (`style`):
//  - 'soft': smoke (sprites, a soft round texture), each growing and fading as it drifts out and up and slows;
//  - 'cartoon': flat white balls (cel shaded, solid), each popping up and shrinking away to nothing (no fade);
//  - 'both': each puff both ways at once (smoke round the balls); 'none': no dust at all.
//
//   const dust = new MovementDust();  scene.add(dust.view);
//   each frame: dust.update(delta, controller);      // a FreeController fits: position, heading, grounded, velocity,
//                                                    // jumps, airJumps, landings, landingSpeed

import * as THREE from 'three';

/** What it reads off the body each frame (the character package's FreeController has all of it). */
export interface DustBody {
    readonly position: THREE.Vector3;
    readonly heading: number;
    readonly grounded: boolean;
    /** Flat velocity (m/s). */
    readonly velocity: THREE.Vector3;
    /** Counters: a change since last frame is an event. */
    readonly jumps: number;
    readonly airJumps: number;
    readonly landings: number;
    /** The last landing's fall speed (m/s). */
    readonly landingSpeed: number;
}

export type DustStyle = 'soft' | 'cartoon' | 'both' | 'none';
export const DUST_STYLES: readonly DustStyle[] = ['soft', 'cartoon', 'both', 'none'];

export interface MovementDustOptions {
    /** Smoke, cartoon balls, both, or none. */
    style: DustStyle;
    steps: boolean;
    jumps: boolean;
    airJumps: boolean;
    landings: boolean;
    /** A step's puff every this far (m) at full speed; none slower than `minSpeed` (m/s: walking's quiet). */
    stride: number;
    minSpeed: number;
    /** The smoke's colour and how solid it starts; the cartoon balls' colour. */
    color: THREE.ColorRepresentation;
    opacity: number;
    cartoonColor: THREE.ColorRepresentation;
    /** The pool (puffs alive at once at most). */
    max: number;
}

export const MOVEMENT_DUST: MovementDustOptions = {
    style: 'soft', cartoonColor: '#ffffff', steps: true, jumps: true, airJumps: true, landings: true, stride: 0.75, minSpeed: 1, color: '#f1ece4', opacity: 0.6, max: 80,
};

interface Puff {
    sprite: THREE.Sprite;
    material: THREE.SpriteMaterial;
    /** The cartoon look's. */
    ball: THREE.Mesh;
    cartoon: boolean;
    age: number;
    life: number;
    from: number;
    to: number;
    velocity: THREE.Vector3;
    alpha: number;
}

let texture: THREE.Texture | undefined;
/** A soft white disc (made once). */
function puffTexture(): THREE.Texture {
    if (texture) return texture;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

export class MovementDust {
    public readonly view = new THREE.Group();
    public readonly options: MovementDustOptions;
    private readonly puffs: Puff[] = [];
    private next = 0;
    private travelled = 0;
    private foot = 1;
    private seen?: { jumps: number; airJumps: number; landings: number };
    private readonly at = new THREE.Vector3();
    private readonly ballGeometry = new THREE.IcosahedronGeometry(1, 2);
    private readonly ballMaterial: THREE.MeshToonMaterial;

    public constructor(options: Partial<MovementDustOptions> = {}) {
        this.options = { ...MOVEMENT_DUST, ...options };
        this.view.name = 'MovementDust';
        const map = puffTexture();
        // (Cel shaded: a lit side and a shade side, flat; one material for all of them.)
        this.ballMaterial = new THREE.MeshToonMaterial({ color: this.options.cartoonColor });
        for (let i = 0; i < this.options.max; i++) {
            const material = new THREE.SpriteMaterial({ map, color: this.options.color, transparent: true, opacity: 0, depthWrite: false });
            const sprite = new THREE.Sprite(material);
            sprite.visible = false;
            const ball = new THREE.Mesh(this.ballGeometry, this.ballMaterial);
            ball.visible = false;
            this.view.add(sprite, ball);
            this.puffs.push({ sprite, material, ball, cartoon: false, age: 0, life: 1, from: 0, to: 0, velocity: new THREE.Vector3(), alpha: 0 });
        }
    }

    public update(delta: number, body: DustBody): void {
        const o = this.options;
        // (Events: the counters moved since last frame.)
        if (this.seen) {
            if (body.jumps - body.airJumps > this.seen.jumps - this.seen.airJumps && o.jumps) this.ring(body.position, 7, 0.32, 1.4, 0.45);
            if (body.airJumps > this.seen.airJumps && o.airJumps) this.ring(body.position, 9, 0.38, 1.8, 0.5, -0.6);
            if (body.landings > this.seen.landings && o.landings && body.landingSpeed > 4) {
                const hard = THREE.MathUtils.clamp((body.landingSpeed - 4) / 10, 0, 1);
                this.ring(body.position, Math.round(6 + hard * 8), 0.3 + hard * 0.2, 1.4 + hard * 2.2, 0.4 + hard * 0.2);
            }
        }
        this.seen = { jumps: body.jumps, airJumps: body.airJumps, landings: body.landings };
        // (Steps: moving on the ground, a puff each stride, behind the foot, left then right.)
        const speed = body.velocity.length();
        if (o.steps && body.grounded && speed > o.minSpeed) {
            this.travelled += speed * delta;
            if (this.travelled >= o.stride) {
                this.travelled = 0;
                this.foot = -this.foot;
                const side = this.foot * 0.13, back = -0.12;
                const sx = -Math.cos(body.heading), sz = Math.sin(body.heading);
                const fx = Math.sin(body.heading), fz = Math.cos(body.heading);
                this.at.set(body.position.x + sx * side + fx * back, body.position.y + 0.06, body.position.z + sz * side + fz * back);
                this.emit(this.at, new THREE.Vector3(-fx * 0.4 + (Math.random() - 0.5) * 0.3, 0.45 + Math.random() * 0.25,
                    -fz * 0.4 + (Math.random() - 0.5) * 0.3), 0.55 + Math.random() * 0.2, 0.18, 0.55, 0.8);
            }
        } else this.travelled = o.stride * 0.6;
        for (const puff of this.puffs) {
            const shown = puff.cartoon ? puff.ball : puff.sprite;
            if (!shown.visible) continue;
            puff.age += delta;
            const t = puff.age / puff.life;
            if (t >= 1) { shown.visible = false; continue; }
            // (Slowing as it goes: a puff, not a spray.)
            puff.velocity.multiplyScalar(Math.exp(-3.2 * delta));
            shown.position.addScaledVector(puff.velocity, delta);
            if (puff.cartoon) {
                // (Pops up to full size fast, then shrinks away to nothing: solid all the while.)
                const grow = t < 0.2 ? Math.sin(t / 0.2 * Math.PI / 2) : 1;
                const shrink = t > 0.2 ? 1 - ((t - 0.2) / 0.8) ** 1.6 : 1;
                shown.scale.setScalar(Math.max(1e-3, puff.to * 0.36 * grow * shrink));
                continue;
            }
            const eased = 1 - (1 - t) * (1 - t);
            shown.scale.setScalar(puff.from + (puff.to - puff.from) * eased);
            puff.material.opacity = puff.alpha * (1 - t) * (1 - t);
        }
    }

    /** Clears every puff (a teleport, a respawn). */
    public clear(): void {
        for (const puff of this.puffs) puff.sprite.visible = puff.ball.visible = false;
        this.seen = undefined;
    }

    public dispose(): void {
        for (const puff of this.puffs) puff.material.dispose();
        this.ballGeometry.dispose();
        this.ballMaterial.dispose();
        this.view.removeFromParent();
    }

    /** `count` puffs round `at`, outward at `speed` (m/s), `size` growing to x2.6, `life` s; `lift`: up (negative: down). */
    private ring(at: THREE.Vector3, count: number, size: number, speed: number, life: number, lift = 0.25): void {
        const start = Math.random() * Math.PI * 2;
        for (let i = 0; i < count; i++) {
            const angle = start + i / count * Math.PI * 2;
            this.at.set(at.x + Math.cos(angle) * 0.15, at.y + 0.05, at.z + Math.sin(angle) * 0.15);
            const out = speed * (0.8 + Math.random() * 0.4);
            this.emit(this.at, new THREE.Vector3(Math.cos(angle) * out, lift + Math.random() * 0.3, Math.sin(angle) * out),
                life * (0.85 + Math.random() * 0.3), size, size * 2.6, 1);
        }
    }

    /** A puff in the style now (switching it leaves the ones out there as they are): one, or one of each for 'both'. */
    private emit(at: THREE.Vector3, velocity: THREE.Vector3, life: number, from: number, to: number, strength: number): void {
        const style = this.options.style;
        if (style === 'none') return;
        if (style === 'both') {
            this.emitOne(true, at, velocity, life, from, to, strength);
            // (The smoke a little behind the ball, slower: round it.)
            this.emitOne(false, at, velocity.clone().multiplyScalar(0.8), life, from, to, strength * 0.8);
            return;
        }
        this.emitOne(style === 'cartoon', at, velocity, life, from, to, strength);
    }

    private emitOne(cartoon: boolean, at: THREE.Vector3, velocity: THREE.Vector3, life: number, from: number, to: number, strength: number): void {
        const puff = this.puffs[this.next];
        this.next = (this.next + 1) % this.puffs.length;
        puff.cartoon = cartoon;
        puff.sprite.visible = puff.ball.visible = false;
        const shown = puff.cartoon ? puff.ball : puff.sprite;
        shown.position.copy(at);
        shown.scale.setScalar(puff.cartoon ? 1e-3 : from);
        shown.visible = true;
        if (puff.cartoon) this.ballMaterial.color.set(this.options.cartoonColor);
        puff.velocity.copy(velocity);
        puff.age = 0;
        puff.life = life;
        puff.from = from;
        puff.to = to;
        puff.alpha = this.options.opacity * strength;
        puff.material.color.set(this.options.color);
        puff.material.opacity = puff.alpha;
    }
}
