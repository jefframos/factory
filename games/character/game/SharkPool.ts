// SharkPool.ts: shark water's sharks. Fins cut about the surface (each with its dark shape under the water and ripples
// spreading behind it), steering for spots round the pool, round anything standing in it and clear of each other. Wade
// in and the nearest comes for you (`hunt`): it turns your way, then after a moment's grace charges; out before it
// reaches you and it gives up. Caught: a shark breaches under you: it bursts up, jaws open, in a splash, snaps them shut
// on you and arcs back down in another (`attack`). One per shark pool; GymShowcase owns them.
//
//   const sharks = new SharkPool(scene, pool, obstacles);
//   sharks.update(delta);            // each frame
//   if (sharks.hunt(inWater ? position : undefined, delta)) sharks.attack(position);   // each fixed step
//   // attack: `swallowed` turns true when the jaws shut

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** The sharks' settings (the Effects panel). */
export const SHARKS = {
    /** Fins per pool: one per this many square metres (at least one, at most `max`). */
    perArea: 60,
    max: 6,
    /** The hunt: how long after you're in the water it starts its charge (s: the grace, it turns your way meanwhile);
     *  its charge's speed (m/s) and turning (x); how close it bites (m); the longest it hunts before it gets you
     *  anyway, out of reach or not (s). */
    grace: 0.9,
    chase: 4.2,
    chaseTurn: 2.2,
    reach: 0.9,
    maxHunt: 5,
    /** Cruising speed (m/s), the fastest it turns (radians/s), how far ahead it looks for what's in the way (m). */
    speed: 1.7,
    turn: 1.8,
    lookAhead: 1.6,
    /** How far it keeps from the pool's edge and from blocks standing in it (m), and from the other fins (m). */
    margin: 0.75,
    apart: 2.2,
    /** The breach: its leap's speed up (m/s), the fall's gravity (m/s2), how big the shark is (x). */
    leap: 13.5,
    gravity: 20,
    size: 1.15,
    /** The water's surface (m). */
    surface: 0.02,
};

interface Rect { x0: number; x1: number; z0: number; z1: number }

interface Fin {
    view: THREE.Group;
    fin: THREE.Object3D;
    shadow: THREE.Mesh;
    x: number; z: number; heading: number; turnRate: number;
    target: THREE.Vector2; retarget: number;
    /** Ripples' timer; how far it's dived (0 up, 1 under: it hides for an attack, then comes back elsewhere). */
    ripple: number; under: number; diving: boolean; away: number;
    phase: number;
}

interface Ripple { mesh: THREE.Mesh; age: number; life: number; from: number; to: number }
interface Drop { sprite: THREE.Sprite; velocity: THREE.Vector3; age: number; life: number; size: number }

const TAU = Math.PI * 2;

function angleTo(from: number, to: number): number {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/** A soft round dot (the splash's drops), white. */
function dropTexture(): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,0.85)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

/** A shark's shape seen from above, blurred (its body under the water): along y, nose up. */
function shadowTexture(): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 128;
    const g = canvas.getContext('2d')!;
    g.filter = 'blur(5px)';
    g.fillStyle = 'rgba(4,22,40,1)';
    g.beginPath();
    g.ellipse(32, 52, 13, 40, 0, 0, TAU);
    g.fill();
    // (Its fins out to the sides and its tail.)
    g.beginPath();
    g.moveTo(20, 50); g.lineTo(4, 72); g.lineTo(24, 64);
    g.moveTo(44, 50); g.lineTo(60, 72); g.lineTo(40, 64);
    g.moveTo(32, 88); g.lineTo(18, 120); g.lineTo(32, 108); g.lineTo(46, 120);
    g.fill();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

const sharkUrls = import.meta.glob<string>('../assets/models/shark.glb', { eager: true, query: '?url', import: 'default' });
let sharkModel: Promise<GLTF> | undefined;

/**
 * The shark (assets/models/shark.glb: tools/models/build-shark.mjs, also in library3d/files/factory): loaded once,
 * shared. Nose toward +z; its nodes `jaw` (rotation.x opens it), `tail`, `dorsal`; clips swim, bite, open.
 */
function loadShark(): Promise<GLTF> {
    const url = Object.values(sharkUrls)[0];
    if (!url) return Promise.reject(new Error('Shark model missing (node tools/models/build-shark.mjs)'));
    sharkModel ??= new GLTFLoader().loadAsync(url).then((gltf) => {
        gltf.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
        return gltf;
    });
    return sharkModel;
}

export class SharkPool {
    public readonly view = new THREE.Group();
    /** The shark's shut its jaws on the player (hide them): till the next attack. */
    public swallowed = false;
    private readonly fins: Fin[] = [];
    private readonly ripples: Ripple[] = [];
    private readonly drops: Drop[] = [];
    private readonly bounds: Rect;
    private readonly obstacles: Rect[];
    /** The shark that breaches (once its model's loaded): the jaw driven here, the tail by its swim clip. */
    private shark?: { view: THREE.Object3D; jaw?: THREE.Object3D; mixer: THREE.AnimationMixer };
    private disposed = false;
    private readonly textures: THREE.Texture[] = [];
    private readonly materials: THREE.Material[] = [];
    private readonly geometries: THREE.BufferGeometry[] = [];
    private readonly ringMaterial: THREE.MeshBasicMaterial;
    private readonly dropMaterial: THREE.SpriteMaterial;
    /** The breach under way: time since it started (s); where it came up from and the way it's going (xz). */
    private breach?: { t: number; from: THREE.Vector3; way: THREE.Vector2; splashedDown: boolean; bit: boolean };
    private time = 0;

    /** `pool`: its middle and size; `obstacles`: what stands in it (blocks, xz rectangles). */
    /** `sound`: plays a sound by name (the splashes, the bite). */
    public constructor(scene: THREE.Scene, pool: { x: number; z: number; w: number; d: number }, obstacles: readonly Rect[],
        private readonly sound: (name: string, rate?: number, volume?: number) => void = () => {}) {
        this.view.name = 'SharkPool';
        this.bounds = { x0: pool.x - pool.w / 2, x1: pool.x + pool.w / 2, z0: pool.z - pool.d / 2, z1: pool.z + pool.d / 2 };
        this.obstacles = obstacles.map(r => ({ ...r }));
        const dropTex = dropTexture();
        const shadowTex = shadowTexture();
        this.textures.push(dropTex, shadowTex);
        this.ringMaterial = new THREE.MeshBasicMaterial({ color: '#e8fbff', transparent: true, opacity: 0.6, depthWrite: false });
        this.dropMaterial = new THREE.SpriteMaterial({ map: dropTex, color: '#dff7ff', transparent: true, depthWrite: false });
        const shadowMaterial = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.55, depthWrite: false });
        this.materials.push(this.ringMaterial, this.dropMaterial, shadowMaterial);
        const shadowShape = new THREE.PlaneGeometry(1.1, 2.6).rotateX(-Math.PI / 2);
        const ringShape = new THREE.RingGeometry(0.86, 1, 32).rotateX(-Math.PI / 2);
        this.geometries.push(shadowShape, ringShape);
        this.ringGeometry = ringShape;
        this.shadowShape = shadowShape;
        this.shadowMaterial = shadowMaterial;
        this.area = pool.w * pool.d;
        this.centre = new THREE.Vector2(pool.x, pool.z);
        this.fitFins();
        scene.add(this.view);
        loadShark().then((gltf) => {
            if (this.disposed) return;
            this.dorsal = gltf.scene.getObjectByName('dorsal');
            for (const { fin } of this.fins) this.giveFin(fin);
            const view = gltf.scene.clone();
            view.scale.setScalar(SHARKS.size);
            view.visible = false;
            this.view.add(view);
            const mixer = new THREE.AnimationMixer(view);
            const swim = gltf.animations.find((clip) => clip.name === 'swim');
            if (swim) mixer.clipAction(swim).setEffectiveTimeScale(2.2).play();
            this.shark = { view, jaw: view.getObjectByName('jaw'), mixer };
        }).catch((error) => console.warn('SharkPool:', error));
    }

    private readonly ringGeometry: THREE.BufferGeometry;
    private readonly shadowShape: THREE.BufferGeometry;
    private readonly shadowMaterial: THREE.Material;
    private readonly area: number;
    private readonly centre: THREE.Vector2;
    /** The model's back fin (once loaded): each fin's a copy. */
    private dorsal?: THREE.Object3D;
    /** The fin hunting the player, and for how long (s); where they are. */
    private hunter?: Fin;
    private hunting = 0;
    private readonly prey = new THREE.Vector2();

    /** As many fins as SHARKS.perArea makes it (the Effects panel can change it). */
    private fitFins(): void {
        const count = Math.max(1, Math.min(SHARKS.max, Math.round(this.area / Math.max(1, SHARKS.perArea))));
        while (this.fins.length > count) {
            const fin = this.fins.pop()!;
            fin.view.removeFromParent();
            fin.shadow.removeFromParent();
            if (this.hunter === fin) this.hunter = undefined;
        }
        while (this.fins.length < count) {
            const view = new THREE.Group();
            // (Its fin: the model's, once loaded; sunk a little, so it comes up out of the water.)
            const fin = new THREE.Group();
            fin.position.y = -0.12;
            fin.scale.setScalar(SHARKS.size);
            view.add(fin);
            this.giveFin(fin);
            // (The body under the water: drawn just under the surface, before it, so the water tints it.)
            const shadow = new THREE.Mesh(this.shadowShape, this.shadowMaterial);
            shadow.renderOrder = -1;
            this.view.add(shadow);
            this.view.add(view);
            const spot = this.freeSpot() ?? this.centre.clone();
            this.fins.push({
                view, fin, shadow, x: spot.x, z: spot.y, heading: Math.random() * TAU, turnRate: 0,
                target: this.freeSpot() ?? spot.clone(), retarget: 4 + Math.random() * 4,
                ripple: Math.random() * 0.4, under: 0, diving: false, away: 0, phase: Math.random() * TAU,
            });
        }
    }

    private giveFin(fin: THREE.Object3D): void {
        if (!this.dorsal || fin.children.length) return;
        const copy = this.dorsal.clone();
        copy.position.set(0, 0, 0);
        copy.rotation.set(0, 0, 0);
        fin.add(copy);
    }

    /**
     * Each fixed step: the player in the water here (`at`; out of it: undefined). The nearest fin comes for them: turning
     * their way through the grace, then charging. True when it's got them (close enough, or hunting too long): attack.
     */
    public hunt(at: THREE.Vector3 | undefined, delta: number): boolean {
        if (!at || this.breach) {
            this.hunter = undefined;
            this.hunting = 0;
            return false;
        }
        this.prey.set(at.x, at.z);
        if (!this.hunter || this.hunter.diving) {
            let best = Infinity;
            this.hunter = undefined;
            for (const fin of this.fins) {
                const d = Math.hypot(fin.x - at.x, fin.z - at.z);
                if (!fin.diving && d < best) { best = d; this.hunter = fin; }
            }
        }
        this.hunting += delta;
        const hunter = this.hunter;
        if (!hunter) return this.hunting >= SHARKS.maxHunt;
        const close = Math.hypot(hunter.x - at.x, hunter.z - at.z) <= SHARKS.reach;
        return (this.hunting >= SHARKS.grace && close) || this.hunting >= SHARKS.maxHunt;
    }

    /** Inside the pool, `margin` in from its edge and from everything standing in it. */
    private free(x: number, z: number, margin = SHARKS.margin): boolean {
        const b = this.bounds;
        if (x < b.x0 + margin || x > b.x1 - margin || z < b.z0 + margin || z > b.z1 - margin) return false;
        return !this.obstacles.some(r => x > r.x0 - margin && x < r.x1 + margin && z > r.z0 - margin && z < r.z1 + margin);
    }

    /** A random free spot (none found: undefined). */
    private freeSpot(): THREE.Vector2 | undefined {
        const b = this.bounds;
        for (let tries = 0; tries < 40; tries++) {
            const x = THREE.MathUtils.lerp(b.x0, b.x1, Math.random());
            const z = THREE.MathUtils.lerp(b.z0, b.z1, Math.random());
            if (this.free(x, z, SHARKS.margin + 0.3)) return new THREE.Vector2(x, z);
        }
        return undefined;
    }

    /** Heading `heading`, is the way clear (looking ahead along it, at most `upTo` m, `margin` off everything)? */
    private clear(fin: Fin, heading: number, upTo = SHARKS.lookAhead, margin = SHARKS.margin): boolean {
        const dx = Math.sin(heading), dz = Math.cos(heading);
        for (const along of [0.5, 1, SHARKS.lookAhead]) {
            const at = Math.min(along, upTo);
            if (!this.free(fin.x + dx * at, fin.z + dz * at, margin)) return false;
        }
        return true;
    }

    /** The player fell in at `at`: a shark breaches under them (the nearest fin dives for it). */
    public attack(at: THREE.Vector3): void {
        // (The one that hunted them; else the nearest.)
        let nearest = this.hunter && !this.hunter.diving ? this.hunter : undefined, best = Infinity;
        this.hunter = undefined;
        this.hunting = 0;
        if (!nearest) for (const fin of this.fins) {
            const d = Math.hypot(fin.x - at.x, fin.z - at.z);
            if (!fin.diving && d < best) { best = d; nearest = fin; }
        }
        // (It comes from where the fin was, toward them; or, too far off, from just behind them.)
        const way = new THREE.Vector2(at.x - (nearest?.x ?? at.x - 1), at.z - (nearest?.z ?? at.z));
        if (way.lengthSq() < 1e-4) way.set(0, 1);
        way.normalize();
        if (nearest) { nearest.diving = true; nearest.away = 2.8; }
        // (Under the surface, set back so the nose meets them as the jaws shut.)
        const bite = this.biteTime();
        const from = new THREE.Vector3(at.x - way.x * 1.5 * bite, -2.6, at.z - way.y * 1.5 * bite);
        this.breach = { t: 0, from, way, splashedDown: false, bit: false };
        this.swallowed = false;
        this.splash(at, 26, 5.5, 1);
        this.sound('splash', 0.9);
    }

    /** When the shark's nose reaches the player's middle (s into the breach). */
    private biteTime(): number {
        // (Rising from 2.6 under at `leap`, under gravity, to 1 m up: the first time it's there.)
        const { leap, gravity } = SHARKS;
        const rise = 2.6 + 1;
        const disc = leap * leap - 2 * gravity * rise;
        return disc > 0 ? (leap - Math.sqrt(disc)) / gravity : leap / gravity;
    }

    /** A splash at `at` (on the surface): `count` drops thrown up to about `speed`, ripples spreading `size` (x). */
    private splash(at: THREE.Vector3, count: number, speed: number, size: number): void {
        for (let i = 0; i < count; i++) {
            const sprite = new THREE.Sprite(this.dropMaterial.clone());
            this.materials.push(sprite.material);
            const angle = Math.random() * TAU;
            const out = speed * (0.15 + Math.random() * 0.35);
            sprite.position.set(at.x + Math.cos(angle) * 0.3, SHARKS.surface + 0.1, at.z + Math.sin(angle) * 0.3);
            this.view.add(sprite);
            this.drops.push({
                sprite, velocity: new THREE.Vector3(Math.cos(angle) * out, speed * (0.55 + Math.random() * 0.6), Math.sin(angle) * out),
                age: -Math.random() * 0.06, life: 0.7 + Math.random() * 0.5, size: 0.18 + Math.random() * 0.22,
            });
        }
        this.ring(at.x, at.z, 0.4 * size, 2.4 * size, 0.9);
        this.ring(at.x, at.z, 0.2 * size, 1.5 * size, 0.7);
    }

    private ring(x: number, z: number, from: number, to: number, life: number): void {
        const mesh = new THREE.Mesh(this.ringGeometry, this.ringMaterial.clone());
        this.materials.push(mesh.material as THREE.Material);
        mesh.position.set(x, SHARKS.surface + 0.012, z);
        mesh.scale.setScalar(from);
        this.view.add(mesh);
        this.ripples.push({ mesh, age: 0, life, from, to });
    }

    public update(delta: number): void {
        this.time += delta;
        this.fitFins();
        for (const fin of this.fins) this.swim(fin, delta);
        this.stepBreach(delta);
        // (Ripples spreading and fading.)
        for (let i = this.ripples.length - 1; i >= 0; i--) {
            const r = this.ripples[i];
            r.age += delta;
            const t = r.age / r.life;
            if (t >= 1) { this.remove(r.mesh); this.ripples.splice(i, 1); continue; }
            r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.from, r.to, 1 - (1 - t) * (1 - t)));
            (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - t);
        }
        // (Drops: thrown up, falling back, fading.)
        for (let i = this.drops.length - 1; i >= 0; i--) {
            const d = this.drops[i];
            d.age += delta;
            if (d.age < 0) { d.sprite.visible = false; continue; }
            const t = d.age / d.life;
            if (t >= 1 || d.sprite.position.y < SHARKS.surface - 0.05) { this.remove(d.sprite); this.drops.splice(i, 1); continue; }
            d.sprite.visible = true;
            d.velocity.y -= SHARKS.gravity * 0.75 * delta;
            d.sprite.position.addScaledVector(d.velocity, delta);
            d.sprite.scale.setScalar(d.size * (1 - 0.4 * t));
            d.sprite.material.opacity = 1 - t * t;
        }
    }

    private remove(object: THREE.Mesh | THREE.Sprite): void {
        object.removeFromParent();
        const material = object.material as THREE.Material;
        material.dispose();
        const at = this.materials.indexOf(material);
        if (at >= 0) this.materials.splice(at, 1);
    }

    /** A fin's step: steering for its target, round what's in the way, clear of the others. */
    private swim(fin: Fin, delta: number): void {
        // (Dived for an attack: under a while, then up somewhere else.)
        if (fin.diving) {
            fin.under = Math.min(1, fin.under + delta * 3);
            fin.away -= delta;
            if (fin.away <= 0) {
                const spot = this.freeSpot();
                if (spot) { fin.x = spot.x; fin.z = spot.y; }
                fin.diving = false;
            }
        } else fin.under = Math.max(0, fin.under - delta * 0.8);
        // (Hunting: for the player; charging once the grace is up, nearer the edges and blocks than it'd cruise.)
        const hunter = fin === this.hunter;
        const charging = hunter && this.hunting >= SHARKS.grace;
        const margin = hunter ? Math.min(SHARKS.margin, 0.3) : SHARKS.margin;
        if (hunter) fin.target.copy(this.prey);
        fin.retarget -= delta;
        if (!hunter && (fin.retarget <= 0 || Math.hypot(fin.target.x - fin.x, fin.target.y - fin.z) < 1)) {
            const spot = this.freeSpot();
            if (spot) fin.target.copy(spot);
            fin.retarget = 5 + Math.random() * 5;
        }
        // (Toward its target, pushed off the others.)
        let wantX = fin.target.x - fin.x, wantZ = fin.target.y - fin.z;
        const length = Math.hypot(wantX, wantZ) || 1;
        wantX /= length; wantZ /= length;
        for (const other of this.fins) {
            if (hunter || other === fin || other.diving) continue;
            const dx = fin.x - other.x, dz = fin.z - other.z, d = Math.hypot(dx, dz);
            if (d > 1e-3 && d < SHARKS.apart) { wantX += (dx / d) * (SHARKS.apart - d) * 1.2; wantZ += (dz / d) * (SHARKS.apart - d) * 1.2; }
        }
        let want = Math.atan2(wantX, wantZ);
        // (Something in the way: the nearest way round that's clear, trying either side of it in turn.)
        const upTo = hunter ? Math.max(0.5, length - 0.2) : SHARKS.lookAhead;
        if (!this.clear(fin, want, upTo, margin)) {
            let found = false;
            for (let step = 1; step <= 8 && !found; step++) {
                for (const side of [1, -1]) {
                    const tryHeading = want + side * step * 0.35;
                    if (this.clear(fin, tryHeading, upTo, margin)) { want = tryHeading; found = true; break; }
                }
            }
            // (Boxed in: round, and a new target.)
            if (!found) { want = fin.heading + Math.PI; fin.retarget = 0; }
        }
        const turnRate = SHARKS.turn * (hunter ? SHARKS.chaseTurn : 1);
        const turn = THREE.MathUtils.clamp(angleTo(fin.heading, want), -turnRate * delta, turnRate * delta);
        fin.heading += turn;
        fin.turnRate += (turn / Math.max(delta, 1e-4) - fin.turnRate) * Math.min(1, delta * 6);
        // (Slower turning hard; the step only if it stays clear (a block's corner): else it turns on the spot.)
        const speed = (charging ? SHARKS.chase : SHARKS.speed) * (1 - 0.4 * Math.min(1, Math.abs(fin.turnRate) / turnRate));
        const nx = fin.x + Math.sin(fin.heading) * speed * delta, nz = fin.z + Math.cos(fin.heading) * speed * delta;
        if (this.free(nx, nz, margin * 0.6)) { fin.x = nx; fin.z = nz; }
        // (Drawn: bobbing, leaning into its turns, sunk as it dives.)
        const bob = Math.sin(this.time * 2.2 + fin.phase) * 0.03;
        fin.view.position.set(fin.x, SHARKS.surface + bob - fin.under * 0.8, fin.z);
        fin.view.rotation.set(0, fin.heading, 0);
        fin.fin.rotation.z = THREE.MathUtils.clamp(-fin.turnRate * 0.18, -0.3, 0.3) + Math.sin(this.time * 3 + fin.phase) * 0.04;
        fin.view.visible = fin.under < 0.99;
        fin.fin.scale.setScalar(SHARKS.size);
        // (Its body under the water, behind the fin; fainter as it dives.)
        fin.shadow.position.set(fin.x - Math.sin(fin.heading) * 0.35, SHARKS.surface - 0.008, fin.z - Math.cos(fin.heading) * 0.35);
        fin.shadow.rotation.y = fin.heading + Math.PI;
        fin.shadow.visible = fin.under < 0.99;
        fin.shadow.scale.setScalar(1 - fin.under * 0.3);
        // (Ripples off it as it goes.)
        fin.ripple -= delta;
        // (Charging: faster, bigger ripples: a wake, the warning to get out.)
        if (fin.ripple <= 0 && fin.under < 0.5) {
            fin.ripple = charging ? 0.12 : 0.32;
            this.ring(fin.x + Math.sin(fin.heading) * 0.2, fin.z + Math.cos(fin.heading) * 0.2, 0.15, charging ? 1.3 : 0.9, 1.1);
        }
    }

    /** The breach: up out of the water along its arc, nose along its way of going, the jaws opening then snapping shut. */
    private stepBreach(delta: number): void {
        const breach = this.breach;
        if (!this.shark) {
            // (No model yet: the bite still happens, on time.)
            if (breach && (breach.t += delta) >= this.biteTime()) { this.swallowed = true; this.breach = undefined; }
            return;
        }
        const { view, jaw, mixer } = this.shark;
        if (!breach) { view.visible = false; return; }
        mixer.update(delta);
        breach.t += delta;
        const { leap, gravity } = SHARKS;
        const t = breach.t;
        const across = 1.5;
        const y = breach.from.y + leap * t - 0.5 * gravity * t * t;
        const vy = leap - gravity * t;
        view.position.set(breach.from.x + breach.way.x * across * t, y, breach.from.z + breach.way.y * across * t);
        // (Nose along its path: up, over, down; a little roll.)
        const pitch = Math.atan2(vy, across);
        view.rotation.set(0, 0, 0);
        view.rotateY(Math.atan2(breach.way.x, breach.way.y));
        view.rotateX(-pitch);
        view.rotateZ(Math.sin(t * 5) * 0.15);
        view.visible = true;
        view.scale.setScalar(SHARKS.size);
        // (Jaws: open wide on the way up, shut at the bite, chomping once after.)
        const bite = this.biteTime();
        const open = t < bite ? THREE.MathUtils.smoothstep(t, 0, bite * 0.7) : Math.max(0, 1 - (t - bite) / 0.06) + Math.max(0, Math.sin((t - bite - 0.15) * 14)) * 0.25 * Math.max(0, 1 - (t - bite) * 2);
        if (jaw) jaw.rotation.x = 0.85 * open;
        if (!breach.bit && t >= bite) {
            breach.bit = true;
            this.swallowed = true;
            this.splash(view.position.clone().setY(SHARKS.surface), 14, 4, 0.6);
            this.sound('chomp', 0.85);
        }
        // (Back into the water: a big splash; under, gone.)
        if (!breach.splashedDown && vy < 0 && y < SHARKS.surface + 0.4) {
            breach.splashedDown = true;
            this.splash(view.position.clone().setY(SHARKS.surface), 30, 6, 1.2);
            this.sound('splash', 0.75);
        }
        if (breach.splashedDown && y < -2.5) { this.breach = undefined; view.visible = false; }
    }

    /** Back to swimming (the player's been put back). */
    public reset(): void {
        this.swallowed = false;
    }

    public dispose(): void {
        // (Its own geometry, materials and textures; the model's are shared, loaded once.)
        this.disposed = true;
        this.view.removeFromParent();
        for (const g of this.geometries) g.dispose();
        for (const m of this.materials) m.dispose();
        for (const t of this.textures) t.dispose();
    }
}
