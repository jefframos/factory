// LevelFx.ts
//
// What makes collecting feel good: "+N" popping over each pickup (bigger in a streak), the LEVEL UP banner (rays turning
// behind it, the level, how much faster and higher you are now), and in the world a ring and sparks bursting round the
// player. Each has its switch in LAVA_FX.

import * as PIXI from 'pixi.js';
import * as THREE from 'three';
import gsap from 'gsap';
import type { WardrobeParts } from '../../character/customization/parts';
import { LAVA_FX, LEVELS } from './LavaConfig';

/** The banner's size and look; the pops' rise. */
const BANNER = { width: 540, height: 118, title: 64, stat: 30, chip: { width: 230, height: 62, gap: 18, icon: 40 } };
const POP = { rise: 70, seconds: 0.75 };

export class LevelFx {
    public readonly view = new PIXI.Container();
    /** Ends the banner up now (its tweens stopped, it destroyed). */
    private endBanner?: () => void;

    public constructor(private readonly parts: WardrobeParts, private readonly screen: () => PIXI.Rectangle) {
        this.view.eventMode = 'none';
    }

    /** "+N" rising from `at` (screen), `size` px; `color` gold for coins, violet for gems. */
    public pop(at: PIXI.Point, words: string, size: number, color = 0xffd84a): void {
        if (!LAVA_FX.coinText) return;
        const text = this.parts.text(words, size, color);
        text.position.copyFrom(at);
        this.view.addChild(text);
        text.scale.set(0.4);
        gsap.timeline({ onComplete: () => text.destroy() })
            .to(text.scale, { x: 1, y: 1, duration: 0.18, ease: 'back.out(3)' })
            .to(text, { y: at.y - POP.rise, duration: POP.seconds, ease: 'power1.out' }, 0)
            .to(text, { alpha: 0, duration: 0.25 }, POP.seconds - 0.25);
    }

    /** The LEVEL UP banner for `level`; `middle` gets where its centre is (for the bonus coins to fly from). */
    public banner(level: number, middle: (at: PIXI.Point) => void): void {
        const { width, height } = this.screen();
        const at = new PIXI.Point(width / 2, height * 0.3);
        middle(at);
        if (!LAVA_FX.levelBanner) return;
        // (One at a time: the one before goes, its tweens stopped first (a tween on a destroyed one throws every frame).)
        this.endBanner?.();
        const banner = new PIXI.Container();
        const tweens: gsap.core.Animation[] = [];
        const end = () => {
            for (const tween of tweens) tween.kill();
            if (this.endBanner === end) this.endBanner = undefined;
            banner.destroy({ children: true });
        };
        this.endBanner = end;
        banner.position.copyFrom(at);
        const fit = Math.min(1, (width * 0.92) / BANNER.width);
        const rays = this.parts.sprite('Image_Effect_Rotate', 420);
        rays.alpha = 0.7;
        rays.tint = 0xffe27a;
        // (The package's ribbon slices: parts.ribbonTitle's.)
        const ribbon = this.parts.frame('Title_Ribbon01_Yellow', [150, 25, 150, 55], BANNER.width, BANNER.height, 0.5);
        ribbon.position.set(-BANNER.width / 2, -BANNER.height / 2);
        const title = this.parts.text(`LEVEL ${level}!`, BANNER.title, 0xffffff, BANNER.width - 150);
        title.y = -BANNER.height / 2 + BANNER.height * 0.46;
        const steps = Math.min(level, LEVELS.cap) - 1;
        const capped = level >= LEVELS.cap;
        const chips = new PIXI.Container();
        chips.y = BANNER.height / 2 + BANNER.chip.height / 2 + 10;
        [['PictoIcon_Boots', capped ? 'MAX SPEED' : `SPEED +${Math.round(LEVELS.speedPer * steps * 100)}%`],
            ['PictoIcon_Arrow_Up', capped ? 'MAX JUMP' : `JUMP +${Math.round(LEVELS.jumpPer * steps * 100)}%`]]
            .forEach(([icon, words], i) => {
                const chip = new PIXI.Container();
                chip.x = (i - 0.5) * (BANNER.chip.width + BANNER.chip.gap);
                const back = this.parts.frame('BasicFrame_Round12', [12, 12, 12, 12], BANNER.chip.width, BANNER.chip.height);
                back.tint = 0x1d3350;
                back.alpha = 0.92;
                back.position.set(-BANNER.chip.width / 2, -BANNER.chip.height / 2);
                const art = this.parts.sprite(icon, BANNER.chip.icon);
                art.x = -BANNER.chip.width / 2 + 32;
                const text = this.parts.text(words, BANNER.stat, 0x9dffb0, BANNER.chip.width - 70);
                text.x = 22;
                chip.addChild(back, art, text);
                chips.addChild(chip);
                chip.scale.set(0);
                tweens.push(gsap.to(chip.scale, { x: 1, y: 1, duration: 0.35, delay: 0.25 + i * 0.12, ease: 'back.out(2.5)' }));
            });
        banner.addChild(rays, ribbon, title, chips);
        this.view.addChild(banner);
        banner.scale.set(0.2 * fit);
        tweens.push(gsap.to(rays, { rotation: Math.PI, duration: LEVELS.banner + 0.6, ease: 'none' }));
        tweens.push(gsap.timeline({ onComplete: end })
            .to(banner.scale, { x: fit, y: fit, duration: 0.4, ease: 'back.out(2.2)' })
            .to(banner, { y: at.y - 40, alpha: 0, duration: 0.4, ease: 'power2.in' }, LEVELS.banner));
    }

    public dispose(): void {
        this.endBanner?.();
        gsap.killTweensOf(this.view);
        this.view.destroy({ children: true });
    }
}

/** In the world: a ring growing out from the player's feet, and sparks flying up, on a level up. */
export class LevelBurst {
    public readonly view = new THREE.Group();
    private readonly ring: THREE.Mesh;
    private readonly sparks: THREE.Points;
    private readonly velocities: THREE.Vector3[] = [];
    private time = -1;

    public constructor() {
        this.ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 48), new THREE.MeshBasicMaterial({
            color: '#ffe27a', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
        this.ring.rotation.x = -Math.PI / 2;
        const count = 48;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        for (let i = 0; i < count; i++) this.velocities.push(new THREE.Vector3());
        this.sparks = new THREE.Points(geometry, new THREE.PointsMaterial({
            color: '#fff2a8', size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        this.sparks.frustumCulled = false;
        this.view.add(this.ring, this.sparks);
        this.view.visible = false;
    }

    public play(at: THREE.Vector3): void {
        if (!LAVA_FX.levelBurst) return;
        this.view.position.copy(at);
        this.time = 0;
        this.view.visible = true;
        const positions = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
        this.velocities.forEach((velocity, i) => {
            const angle = (i / this.velocities.length) * Math.PI * 2;
            velocity.set(Math.cos(angle) * (2 + Math.random() * 2), 3 + Math.random() * 4, Math.sin(angle) * (2 + Math.random() * 2));
            positions.setXYZ(i, 0, 0.8, 0);
        });
        positions.needsUpdate = true;
    }

    public update(delta: number, follow: THREE.Vector3): void {
        if (this.time < 0) return;
        this.time += delta;
        const life = 0.9;
        if (this.time >= life) { this.time = -1; this.view.visible = false; return; }
        const t = this.time / life;
        this.view.position.copy(follow);
        this.ring.scale.setScalar(0.4 + t * 3.2);
        this.ring.position.y = 0.08;
        (this.ring.material as THREE.MeshBasicMaterial).opacity = 1 - t;
        const positions = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
        this.velocities.forEach((velocity, i) => {
            velocity.y -= 12 * delta;
            positions.setXYZ(i, positions.getX(i) + velocity.x * delta, positions.getY(i) + velocity.y * delta, positions.getZ(i) + velocity.z * delta);
        });
        positions.needsUpdate = true;
        (this.sparks.material as THREE.PointsMaterial).opacity = 1 - t * t;
    }

    public dispose(): void {
        this.ring.geometry.dispose();
        (this.ring.material as THREE.Material).dispose();
        this.sparks.geometry.dispose();
        (this.sparks.material as THREE.Material).dispose();
        this.view.removeFromParent();
    }
}

/** Back at a checkpoint (the lava, a hit, the portal home): a puff ring on the floor and sparkles swirling up round you. */
export class RespawnFx {
    public readonly view = new THREE.Group();
    private readonly ring: THREE.Mesh;
    private readonly sparks: THREE.Points;
    private readonly seeds: { angle: number; radius: number; rise: number; spin: number }[] = [];
    private time = -1;
    private static readonly LIFE = 0.85;

    public constructor() {
        this.ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.85, 40), new THREE.MeshBasicMaterial({
            color: '#bff4ff', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
        this.ring.rotation.x = -Math.PI / 2;
        this.ring.position.y = 0.06;
        const count = 40;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        const colors = new Float32Array(count * 3);
        const palette = [new THREE.Color('#ffffff'), new THREE.Color('#8fe9ff'), new THREE.Color('#ffe27a')];
        for (let i = 0; i < count; i++) {
            palette[i % palette.length].toArray(colors, i * 3);
            this.seeds.push({ angle: 0, radius: 0, rise: 0, spin: 0 });
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        this.sparks = new THREE.Points(geometry, new THREE.PointsMaterial({
            size: 0.17, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        this.sparks.frustumCulled = false;
        this.view.add(this.ring, this.sparks);
        this.view.visible = false;
    }

    /** At `at` (feet, world). */
    public play(at: THREE.Vector3): void {
        if (!LAVA_FX.respawnFx) return;
        this.view.position.copy(at);
        this.time = 0;
        this.view.visible = true;
        for (const seed of this.seeds) {
            seed.angle = Math.random() * Math.PI * 2;
            seed.radius = 0.35 + Math.random() * 0.5;
            seed.rise = 1.4 + Math.random() * 2.2;
            seed.spin = (3 + Math.random() * 3) * (Math.random() < 0.5 ? -1 : 1);
        }
        this.update(0);
    }

    public update(delta: number): void {
        if (this.time < 0) return;
        this.time += delta;
        if (this.time >= RespawnFx.LIFE) { this.time = -1; this.view.visible = false; return; }
        const t = this.time / RespawnFx.LIFE;
        this.ring.scale.setScalar(0.5 + t * 2.4);
        (this.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
        const positions = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
        this.seeds.forEach((seed, i) => {
            const angle = seed.angle + seed.spin * this.time;
            const radius = seed.radius * (1 - t * 0.6);
            positions.setXYZ(i, Math.cos(angle) * radius, 0.1 + seed.rise * (1 - (1 - t) * (1 - t)), Math.sin(angle) * radius);
        });
        positions.needsUpdate = true;
        (this.sparks.material as THREE.PointsMaterial).opacity = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
    }

    public dispose(): void {
        this.ring.geometry.dispose();
        (this.ring.material as THREE.Material).dispose();
        this.sparks.geometry.dispose();
        (this.sparks.material as THREE.Material).dispose();
        this.view.removeFromParent();
    }
}
