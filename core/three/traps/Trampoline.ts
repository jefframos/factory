// Trampoline.ts
//
// A round bouncy cushion on springs (part of the obstacle kit, beside the traps): land on it and it throws you up, a
// little higher than a jump (higher still holding jump), squashing and wobbling as it does. A soft domed cushion in a
// padded rim, on coiled springs over a base plate.
//
// It doesn't move bodies itself: the game stands a collider on it (`box`: the square inside the round pad, its top the
// pad's) and asks it each step whether to launch.
//
//   const trampoline = new Trampoline({ radius: 1.3, bounce: 10 }).place(floor);
//   scene.add(trampoline.view); physics.addStatic(trampoline.box.min, trampoline.box.max);
//   each step: const up = trampoline.step(delta, feet, grounded, holdingJump); if (up) controller.launch(new Vector3(0, up, 0));

import * as THREE from 'three';

export interface TrampolineOptions {
    /** The pad's radius (m), its top over the floor (m). */
    radius?: number;
    height?: number;
    /** The launch (m/s up; a jump's about 7), times `boost` holding jump. */
    bounce?: number;
    boost?: number;
    /** The cushion's colour, the rim's, the springs' and base's. */
    color?: THREE.ColorRepresentation;
    rim?: THREE.ColorRepresentation;
    metal?: THREE.ColorRepresentation;
    /** Springs round the rim. */
    springs?: number;
}

export const TRAMPOLINE_DEFAULTS: Required<TrampolineOptions> = {
    radius: 1.3, height: 0.55, bounce: 10, boost: 1.25, color: '#ff5e9a', rim: '#3a7bea', metal: '#c3c9d2', springs: 6,
};

/** A coiled spring's centre line: `turns` round, `radius` out, from `bottom` up to `top`. */
class Coil extends THREE.Curve<THREE.Vector3> {
    public constructor(private readonly turns: number, private readonly radius: number, private readonly bottom: number,
        private readonly top: number) { super(); }

    public override getPoint(t: number, out = new THREE.Vector3()): THREE.Vector3 {
        const angle = t * this.turns * Math.PI * 2;
        return out.set(Math.cos(angle) * this.radius, this.bottom + (this.top - this.bottom) * t, Math.sin(angle) * this.radius);
    }
}

export class Trampoline {
    public readonly view = new THREE.Group();
    /** It launched someone (each bounce). */
    public onBounce?: () => void;
    private readonly options: Required<TrampolineOptions>;
    /** The cushion and rim: squashed on a bounce. */
    private readonly pad = new THREE.Group();
    private readonly disposables: { dispose(): void }[] = [];
    /** Seconds since the last bounce (its wobble). */
    private since = 10;
    private readonly local = new THREE.Vector3();

    public constructor(options: TrampolineOptions = {}) {
        this.options = { ...TRAMPOLINE_DEFAULTS, ...options };
        const { radius, height, color, rim, metal, springs } = this.options;
        this.view.name = 'Trampoline';
        const material = (c: THREE.ColorRepresentation, roughness: number, metalness = 0) => {
            const m = new THREE.MeshStandardMaterial({ color: c, roughness, metalness });
            this.disposables.push(m);
            return m;
        };
        const mesh = (geometry: THREE.BufferGeometry, m: THREE.Material) => {
            this.disposables.push(geometry);
            const result = new THREE.Mesh(geometry, m);
            result.castShadow = result.receiveShadow = true;
            return result;
        };
        // (The base plate on the floor.)
        const base = mesh(new THREE.CylinderGeometry(radius * 1.05, radius * 1.1, 0.1, 40).translate(0, 0.05, 0), material(rim, 0.6));
        // (Coiled springs from the plate up to the rim, round the edge.)
        const springGeometry = new THREE.TubeGeometry(new Coil(5, 0.11, 0.1, height - 0.12), 60, 0.025, 6, false);
        const springMaterial = material(metal, 0.3, 0.8);
        for (let i = 0; i < springs; i++) {
            const angle = i / springs * Math.PI * 2;
            const spring = new THREE.Mesh(springGeometry, springMaterial);
            spring.position.set(Math.cos(angle) * radius * 0.78, 0, Math.sin(angle) * radius * 0.78);
            spring.castShadow = true;
            this.view.add(spring);
        }
        this.disposables.push(springGeometry);
        // (The padded rim, and the cushion domed inside it, its top at `height`.)
        const ring = mesh(new THREE.TorusGeometry(radius * 0.94, 0.13, 14, 48).rotateX(Math.PI / 2), material(rim, 0.55));
        ring.position.y = -0.06;
        const dome = new THREE.SphereGeometry(radius * 0.92, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2);
        // (Domed 0.14 m.)
        dome.scale(1, 0.14 / (radius * 0.92), 1);
        const cushion = mesh(dome, material(color, 0.75));
        cushion.position.y = -0.1;
        // (A ring of a lighter colour on the cushion: where to land.)
        const target = mesh(new THREE.RingGeometry(radius * 0.32, radius * 0.42, 40).rotateX(-Math.PI / 2),
            new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, transparent: true, opacity: 0.55, depthWrite: false }));
        this.disposables.push(target.material as THREE.Material);
        target.position.y = 0.045;
        this.pad.add(ring, cushion, target);
        this.pad.position.y = height;
        this.view.add(base, this.pad);
    }

    /** Its middle on the floor (world). */
    public place(floor: THREE.Vector3): this {
        this.view.position.copy(floor);
        this.view.updateMatrixWorld(true);
        return this;
    }

    /** A collider for the game's physics (world): the square inside the round pad, from the floor to its top. */
    public get box(): { min: THREE.Vector3; max: THREE.Vector3 } {
        const { radius, height } = this.options;
        const half = radius * 0.72, at = this.view.position;
        return { min: new THREE.Vector3(at.x - half, at.y, at.z - half), max: new THREE.Vector3(at.x + half, at.y + height, at.z + half) };
    }

    /**
     * Each step: a body standing on the pad (`feet` world, `grounded`) is launched: the speed up to launch it with
     * (bounce, or bounce x boost while `holdingJump`); none, not on it. Also runs its wobble.
     */
    public step(delta: number, feet: THREE.Vector3, grounded: boolean, holdingJump: boolean): number | undefined {
        this.update(delta);
        if (!grounded) return undefined;
        const { radius, height, bounce, boost } = this.options;
        this.local.copy(feet).sub(this.view.position);
        if (Math.hypot(this.local.x, this.local.z) > radius || Math.abs(this.local.y - height) > 0.12) return undefined;
        this.since = 0;
        this.onBounce?.();
        return bounce * (holdingJump ? boost : 1);
    }

    /** The wobble (a bounce squashes the pad, it springs back and settles). step() runs it; call it alone when idle. */
    public update(delta: number): void {
        this.since += delta;
        const t = this.since;
        const squash = t < 3 ? 0.35 * Math.exp(-6 * t) * Math.cos(t * 18) : 0;
        this.pad.scale.set(1 + squash * 0.25, 1 - squash, 1 + squash * 0.25);
        this.pad.position.y = this.options.height - squash * 0.12;
    }

    public dispose(): void {
        for (const item of this.disposables) item.dispose();
        this.view.removeFromParent();
    }
}
